import express from 'express';
import helmet from 'helmet';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  businesses,
  businessMemberships,
  contactInquiries,
  deliveryOrders,
  drivers,
  orderStatusHistory,
  subscriptionPlans,
  subscriptions,
  vehicles,
} from './src/db/schema.ts';
import {
  createRateLimiter,
  requireAuth,
  validateOrigin,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  ensurePlansSeeded,
  getActiveBusinessPlan,
  getIntegrationStatus,
  logAudit,
  seedBusinessDemoData,
  serializePlan,
  slugify,
} from './src/server/helpers.ts';
import { businessRouter } from './src/server/routes-business.ts';
import { adminRouter } from './src/server/routes-admin.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrapServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Safe security headers compatible with preview iframe embedding
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(express.json({ limit: '6mb' }));
  app.use('/api', validateOrigin);

  const publicLimiter = createRateLimiter('public', 60, 60_000);
  const authLimiter = createRateLimiter('auth', 120, 60_000);

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'DispatchPro', timestamp: new Date().toISOString() });
  });

  // Public subscription plans for landing page & pricing
  app.get('/api/plans', publicLimiter, async (_req, res) => {
    try {
      await ensurePlansSeeded();
      const rows = await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.isActive, true))
        .orderBy(subscriptionPlans.sortOrder);
      res.json({ plans: rows.map(serializePlan) });
    } catch (error) {
      console.error('[Plans] GET error:', error);
      res.status(500).json({ error: 'Failed to load subscription plans.' });
    }
  });

  // Public contact inquiry form
  app.post('/api/contact', publicLimiter, async (req, res) => {
    const schema = z.object({
      name: z.string().min(2).max(120),
      businessName: z.string().max(120).optional(),
      email: z.string().email(),
      phone: z.string().min(6).max(40),
      message: z.string().min(5).max(1500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Please complete all required fields.' });
      return;
    }
    try {
      await db.insert(contactInquiries).values({
        name: parsed.data.name,
        businessName: parsed.data.businessName ?? '',
        email: parsed.data.email,
        phone: parsed.data.phone,
        message: parsed.data.message,
      });
      res.status(201).json({ message: 'Thank you. Our team has received your inquiry.' });
    } catch (error) {
      console.error('[Contact] POST error:', error);
      res.status(500).json({ error: 'Failed to submit inquiry. Please try again.' });
    }
  });

  // Public customer delivery tracking link (strictly non-PII)
  app.get('/api/public/track/:token', publicLimiter, async (req, res) => {
    const token = String(req.params['token'] ?? '').trim();
    if (token.length < 8 || token.length > 64) {
      res.status(400).json({ error: 'Invalid tracking link.' });
      return;
    }
    try {
      const [row] = await db
        .select({
          id: deliveryOrders.id,
          orderNumber: deliveryOrders.orderNumber,
          status: deliveryOrders.status,
          scheduledDate: deliveryOrders.scheduledDate,
          estimatedWindow: deliveryOrders.estimatedWindow,
          deliveryAddress: deliveryOrders.deliveryAddress,
          businessId: deliveryOrders.businessId,
          businessName: businesses.name,
          driverFirstName: drivers.fullName,
          driverConsent: drivers.locationConsentGranted,
          driverLat: drivers.lastLatitude,
          driverLng: drivers.lastLongitude,
          driverLocUpdated: drivers.lastLocationUpdatedAt,
          vehicleType: vehicles.vehicleType,
          vehicleReg: vehicles.registrationNumber,
        })
        .from(deliveryOrders)
        .innerJoin(businesses, eq(deliveryOrders.businessId, businesses.id))
        .leftJoin(drivers, eq(deliveryOrders.assignedDriverId, drivers.id))
        .leftJoin(vehicles, eq(deliveryOrders.assignedVehicleId, vehicles.id))
        .where(eq(deliveryOrders.trackingToken, token))
        .limit(1);

      if (!row) {
        res.status(404).json({ error: 'Tracking link not found or expired.' });
        return;
      }

      const history = await db
        .select({
          newStatus: orderStatusHistory.newStatus,
          note: orderStatusHistory.note,
          createdAt: orderStatusHistory.createdAt,
        })
        .from(orderStatusHistory)
        .where(eq(orderStatusHistory.orderId, row.id))
        .orderBy(desc(orderStatusHistory.createdAt));

      const showLocation =
        row.driverConsent &&
        row.driverLat !== null &&
        row.driverLng !== null &&
        ['accepted', 'picked_up', 'in_transit'].includes(row.status);

      res.json({
        tracking: {
          orderNumber: row.orderNumber,
          businessName: row.businessName,
          status: row.status,
          scheduledDate: row.scheduledDate,
          estimatedWindow: row.estimatedWindow,
          area: row.deliveryAddress.split(',').slice(-2).join(',').trim() || row.deliveryAddress,
          driverFirstName: row.driverFirstName ? row.driverFirstName.split(' ')[0] : null,
          vehicleType: row.vehicleType,
          vehicleReg: row.vehicleReg,
          location: showLocation
            ? { lat: row.driverLat, lng: row.driverLng, updatedAt: row.driverLocUpdated }
            : null,
          history,
        },
      });
    } catch (error) {
      console.error('[Track] GET error:', error);
      res.status(500).json({ error: 'Failed to load tracking details.' });
    }
  });

  // Authenticated session context
  app.get('/api/me', authLimiter, requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensurePlansSeeded();
      const user = req.dbUser!;

      const memberships = await db
        .select({
          businessId: businesses.id,
          businessName: businesses.name,
          businessSlug: businesses.slug,
          industry: businesses.industry,
          city: businesses.city,
          status: businesses.status,
          role: businessMemberships.role,
          business: businesses,
        })
        .from(businessMemberships)
        .innerJoin(businesses, eq(businessMemberships.businessId, businesses.id))
        .where(
          and(
            eq(businessMemberships.userId, user.id),
            eq(businessMemberships.isActive, true),
          ),
        );

      const requestedId = Number(req.headers['x-business-id'] || 0);
      const active =
        memberships.find((m) => m.businessId === requestedId) ?? memberships[0] ?? null;

      let subscription = null;
      let driverProfileId: number | null = null;

      if (active) {
        const subInfo = await getActiveBusinessPlan(active.businessId);
        if (subInfo) {
          subscription = {
            id: subInfo.subscription.id,
            status: subInfo.subscription.status,
            currentPeriodStart: subInfo.subscription.currentPeriodStart,
            currentPeriodEnd: subInfo.subscription.currentPeriodEnd,
            autoRenew: subInfo.subscription.autoRenew,
            plan: serializePlan(subInfo.plan),
          };
        }
        const [drv] = await db
          .select({ id: drivers.id })
          .from(drivers)
          .where(and(eq(drivers.businessId, active.businessId), eq(drivers.userId, user.id)))
          .limit(1);
        driverProfileId = drv?.id ?? null;
      }

      res.json({
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          avatarUrl: user.avatarUrl,
          isSuperAdmin: user.isSuperAdmin,
        },
        memberships: memberships.map((m) => ({
          businessId: m.businessId,
          businessName: m.businessName,
          businessSlug: m.businessSlug,
          industry: m.industry,
          city: m.city,
          status: m.status,
          role: m.role,
        })),
        activeBusiness: active ? active.business : null,
        activeRole: active ? active.role : null,
        subscription,
        driverProfileId,
        integrations: getIntegrationStatus(),
      });
    } catch (error) {
      console.error('[Me] GET error:', error);
      res.status(500).json({ error: 'Failed to load account profile.' });
    }
  });

  // Create a new business workspace (onboarding)
  app.post('/api/onboarding/business', authLimiter, requireAuth, async (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(120),
      industry: z.string().min(2).max(80),
      phone: z.string().min(6).max(40),
      email: z.string().email(),
      address: z.string().min(3).max(200),
      city: z.string().min(2).max(80),
      registrationNumber: z.string().max(80).optional(),
      planSlug: z.enum(['basic', 'business', 'enterprise']).default('business'),
      loadDemoData: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid business details.' });
      return;
    }

    try {
      await ensurePlansSeeded();
      const [plan] = await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.slug, parsed.data.planSlug))
        .limit(1);
      if (!plan) {
        res.status(404).json({ error: 'Selected subscription plan was not found.' });
        return;
      }

      const created = await db.transaction(async (tx) => {
        const [biz] = await tx
          .insert(businesses)
          .values({
            name: parsed.data.name,
            slug: slugify(parsed.data.name),
            industry: parsed.data.industry,
            phone: parsed.data.phone,
            email: parsed.data.email,
            address: parsed.data.address,
            city: parsed.data.city,
            registrationNumber: parsed.data.registrationNumber ?? '',
            ownerUserId: req.dbUser!.id,
            status: 'active',
          })
          .returning();

        await tx.insert(businessMemberships).values({
          businessId: biz.id,
          userId: req.dbUser!.id,
          role: 'owner',
          isActive: true,
        });

        const end = new Date();
        end.setMonth(end.getMonth() + 1);
        await tx.insert(subscriptions).values({
          businessId: biz.id,
          planId: plan.id,
          status: 'active',
          currentPeriodStart: new Date(),
          currentPeriodEnd: end,
          autoRenew: true,
        });

        return biz;
      });

      if (parsed.data.loadDemoData) {
        await seedBusinessDemoData(created.id, req.dbUser!.id, req.dbUser!.email);
      }

      await logAudit({
        businessId: created.id,
        userId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        action: 'BUSINESS_CREATED',
        entityType: 'business',
        entityId: created.id,
        details: { name: created.name, plan: plan.slug },
      });

      res.status(201).json({ business: created });
    } catch (error) {
      console.error('[Onboarding] POST error:', error);
      res.status(500).json({ error: 'Failed to create business workspace.' });
    }
  });

  // Mount tenant-isolated business router and super-admin router
  app.use('/api/biz', authLimiter, businessRouter);
  app.use('/api/admin', authLimiter, adminRouter);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite middleware in dev / static assets in production
  const isProd = process.env['NODE_ENV'] === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Global error handler (no stack leaks)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[Server] Unhandled error:', err);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`DispatchPro server listening on http://0.0.0.0:${port}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Failed to start DispatchPro server:', err);
  process.exit(1);
});
