import express from 'express';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  businesses,
  contactInquiries,
  subscriptionPayments,
  subscriptionPlans,
  subscriptions,
  users,
} from '../db/schema.ts';
import { requireAuth, requireSuperAdmin, type AuthRequest } from '../middleware/auth.ts';
import { logAudit, serializePlan } from './helpers.ts';

export const adminRouter = express.Router();
adminRouter.use(requireAuth, requireSuperAdmin);

const parseId = (raw: string | string[]): number | null => {
  const s = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : null;
};

adminRouter.get('/overview', async (_req, res) => {
  try {
    const allBiz = await db.select().from(businesses).orderBy(desc(businesses.createdAt));
    const allSubs = await db
      .select({
        sub: subscriptions,
        plan: subscriptionPlans,
        businessName: businesses.name,
      })
      .from(subscriptions)
      .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
      .innerJoin(businesses, eq(subscriptions.businessId, businesses.id));

    const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
    const allPlans = await db.select().from(subscriptionPlans).orderBy(subscriptionPlans.sortOrder);
    const subPays = await db
      .select({
        payment: subscriptionPayments,
        businessName: businesses.name,
        planName: subscriptionPlans.name,
      })
      .from(subscriptionPayments)
      .innerJoin(businesses, eq(subscriptionPayments.businessId, businesses.id))
      .innerJoin(subscriptionPlans, eq(subscriptionPayments.planId, subscriptionPlans.id))
      .orderBy(desc(subscriptionPayments.createdAt))
      .limit(50);

    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(60);
    const inquiries = await db
      .select()
      .from(contactInquiries)
      .orderBy(desc(contactInquiries.createdAt))
      .limit(30);

    const now = Date.now();
    const activeSubs = allSubs.filter(
      (s) => s.sub.status === 'active' && s.sub.currentPeriodEnd.getTime() >= now,
    );
    const expiredSubs = allSubs.filter(
      (s) => s.sub.status === 'expired' || s.sub.currentPeriodEnd.getTime() < now,
    );
    const mrrKes = activeSubs.reduce((sum, s) => sum + s.plan.priceKes, 0);

    res.json({
      metrics: {
        totalBusinesses: allBiz.length,
        activeBusinesses: allBiz.filter((b) => b.status === 'active').length,
        suspendedBusinesses: allBiz.filter((b) => b.status === 'suspended').length,
        activeSubscriptions: activeSubs.length,
        expiredSubscriptions: expiredSubs.length,
        totalUsers: allUsers.length,
        mrrKes,
      },
      businesses: allBiz.map((b) => {
        const subRow = allSubs.find((s) => s.sub.businessId === b.id);
        return {
          ...b,
          planName: subRow?.plan.name ?? 'None',
          subscriptionStatus: subRow
            ? subRow.sub.currentPeriodEnd.getTime() < now
              ? 'expired'
              : subRow.sub.status
            : 'none',
          periodEnd: subRow?.sub.currentPeriodEnd ?? null,
        };
      }),
      users: allUsers.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        isSuperAdmin: u.isSuperAdmin,
        isSuspended: u.isSuspended,
        createdAt: u.createdAt,
      })),
      plans: allPlans.map(serializePlan),
      subscriptionPayments: subPays.map((p) => ({
        ...p.payment,
        businessName: p.businessName,
        planName: p.planName,
      })),
      auditLogs: logs,
      inquiries,
    });
  } catch (error) {
    console.error('[Admin] overview error:', error);
    res.status(500).json({ error: 'Failed to load platform overview.' });
  }
});

adminRouter.patch('/businesses/:id/status', async (req: AuthRequest, res) => {
  const id = parseId(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid business ID.' });
    return;
  }
  const schema = z.object({ status: z.enum(['active', 'suspended']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  try {
    const [updated] = await db
      .update(businesses)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(businesses.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    await logAudit({
      businessId: updated.id,
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'ADMIN_BUSINESS_STATUS_CHANGED',
      entityType: 'business',
      entityId: updated.id,
      details: { status: parsed.data.status },
    });
    res.json({ business: updated });
  } catch (error) {
    console.error('[Admin] business status error:', error);
    res.status(500).json({ error: 'Failed to update business status.' });
  }
});

adminRouter.patch('/users/:id/status', async (req: AuthRequest, res) => {
  const id = parseId(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const schema = z.object({ isSuspended: z.boolean() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user status payload.' });
    return;
  }
  if (id === req.dbUser!.id && parsed.data.isSuspended) {
    res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
    return;
  }
  try {
    const [updated] = await db
      .update(users)
      .set({ isSuspended: parsed.data.isSuspended, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await logAudit({
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'ADMIN_USER_STATUS_CHANGED',
      entityType: 'user',
      entityId: updated.id,
      details: { isSuspended: parsed.data.isSuspended },
    });
    res.json({ user: updated });
  } catch (error) {
    console.error('[Admin] user status error:', error);
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

adminRouter.patch('/plans/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid plan ID.' });
    return;
  }
  const schema = z.object({
    priceKes: z.number().int().min(0).max(500_000),
    maxDrivers: z.number().int().min(1).max(1000),
    maxMonthlyDeliveries: z.number().int().min(1).max(1_000_000),
    includesFleet: z.boolean().optional(),
    includesExpenses: z.boolean().optional(),
    includesAdvancedReports: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid plan settings.' });
    return;
  }
  try {
    const [existing] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const [updated] = await db
      .update(subscriptionPlans)
      .set({
        priceKes: parsed.data.priceKes,
        maxDrivers: parsed.data.maxDrivers,
        maxMonthlyDeliveries: parsed.data.maxMonthlyDeliveries,
        includesFleet: parsed.data.includesFleet ?? existing.includesFleet,
        includesExpenses: parsed.data.includesExpenses ?? existing.includesExpenses,
        includesAdvancedReports:
          parsed.data.includesAdvancedReports ?? existing.includesAdvancedReports,
        updatedAt: new Date(),
      })
      .where(eq(subscriptionPlans.id, id))
      .returning();

    await logAudit({
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'ADMIN_PLAN_UPDATED',
      entityType: 'plan',
      entityId: updated.id,
      details: parsed.data,
    });

    res.json({ plan: serializePlan(updated) });
  } catch (error) {
    console.error('[Admin] plan update error:', error);
    res.status(500).json({ error: 'Failed to update subscription plan.' });
  }
});

adminRouter.patch('/subscription-payments/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid payment ID.' });
    return;
  }
  const schema = z.object({ status: z.enum(['confirmed', 'failed']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  try {
    const [updated] = await db
      .update(subscriptionPayments)
      .set({
        status: parsed.data.status,
        confirmedAt: parsed.data.status === 'confirmed' ? new Date() : null,
      })
      .where(eq(subscriptionPayments.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Subscription payment not found.' });
      return;
    }
    res.json({ payment: updated });
  } catch (error) {
    console.error('[Admin] sub payment update error:', error);
    res.status(500).json({ error: 'Failed to update subscription payment.' });
  }
});
