import express from 'express';
import { z } from 'zod';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  businesses,
  businessMemberships,
  customers,
  deliveryOrders,
  drivers,
  expenses,
  maintenanceRecords,
  notifications,
  orderStatusHistory,
  payments,
  proofOfDelivery,
  subscriptionPlans,
  subscriptionPayments,
  subscriptions,
  users,
  vehicles,
} from '../db/schema.ts';
import {
  requireAuth,
  requireBusiness,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  checkDriverLimit,
  checkMonthlyOrderLimit,
  createNotification,
  csvCell,
  generateOrderNumber,
  generateTrackingToken,
  getActiveBusinessPlan,
  getIntegrationStatus,
  logAudit,
  seedBusinessDemoData,
  serializePlan,
  validateSafeImageDataUrl,
} from './helpers.ts';

export const businessRouter = express.Router();

businessRouter.use(requireAuth);

const parseId = (raw: string | string[]): number | null => {
  const s = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const orderStatusEnum = z.enum([
  'pending',
  'assigned',
  'accepted',
  'picked_up',
  'in_transit',
  'delivered',
  'failed',
  'cancelled',
]);

// ============================================================
// BUSINESS SETTINGS & TEAM
// ============================================================
businessRouter.get('/settings', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const members = await db
      .select({
        id: businessMemberships.id,
        role: businessMemberships.role,
        isActive: businessMemberships.isActive,
        createdAt: businessMemberships.createdAt,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
      })
      .from(businessMemberships)
      .innerJoin(users, eq(businessMemberships.userId, users.id))
      .where(eq(businessMemberships.businessId, bizId));

    res.json({ business: req.business, members, integrations: getIntegrationStatus() });
  } catch (error) {
    console.error('[Settings] GET error:', error);
    res.status(500).json({ error: 'Failed to load business settings.' });
  }
});

businessRouter.patch('/settings', requireBusiness(['owner']), async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    industry: z.string().min(2).max(80),
    phone: z.string().min(6).max(40),
    email: z.string().email(),
    address: z.string().min(3).max(200),
    city: z.string().min(2).max(80),
    registrationNumber: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid business details.' });
    return;
  }
  try {
    const [updated] = await db
      .update(businesses)
      .set({
        name: parsed.data.name,
        industry: parsed.data.industry,
        phone: parsed.data.phone,
        email: parsed.data.email,
        address: parsed.data.address,
        city: parsed.data.city,
        registrationNumber: parsed.data.registrationNumber ?? '',
        updatedAt: new Date(),
      })
      .where(eq(businesses.id, req.business!.id))
      .returning();

    await logAudit({
      businessId: req.business!.id,
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'BUSINESS_UPDATED',
      entityType: 'business',
      entityId: req.business!.id,
      details: { name: updated.name },
    });

    res.json({ business: updated });
  } catch (error) {
    console.error('[Settings] PATCH error:', error);
    res.status(500).json({ error: 'Failed to update business settings.' });
  }
});

businessRouter.post('/team', requireBusiness(['owner']), async (req: AuthRequest, res) => {
  const schema = z.object({
    email: z.string().email(),
    fullName: z.string().min(2).max(100),
    role: z.enum(['manager', 'driver']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid team member details.' });
    return;
  }
  try {
    const email = parsed.data.email.toLowerCase().trim();
    const existingUsers = await db.select().from(users).where(eq(users.email, email)).limit(1);
    let targetUserId: number;

    if (existingUsers.length > 0) {
      targetUserId = existingUsers[0].id;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          uid: `pending:${email}`,
          email,
          fullName: parsed.data.fullName,
        })
        .returning();
      targetUserId = created.id;
    }

    await db
      .insert(businessMemberships)
      .values({
        businessId: req.business!.id,
        userId: targetUserId,
        role: parsed.data.role,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: [businessMemberships.businessId, businessMemberships.userId],
        set: { role: parsed.data.role, isActive: true },
      });

    await logAudit({
      businessId: req.business!.id,
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'TEAM_MEMBER_ADDED',
      entityType: 'membership',
      entityId: targetUserId,
      details: { email, role: parsed.data.role },
    });

    res.status(201).json({ message: `Added ${email} as ${parsed.data.role}.` });
  } catch (error) {
    console.error('[Team] POST error:', error);
    res.status(500).json({ error: 'Failed to add team member.' });
  }
});

businessRouter.post('/demo-data', requireBusiness(['owner']), async (req: AuthRequest, res) => {
  try {
    const result = await seedBusinessDemoData(
      req.business!.id,
      req.dbUser!.id,
      req.dbUser!.email,
    );
    res.json({
      message: result.alreadyLoaded
        ? 'Sample demonstration data is already loaded.'
        : 'Sample Kenyan demonstration records have been added.',
      alreadyLoaded: result.alreadyLoaded,
    });
  } catch (error) {
    console.error('[DemoData] POST error:', error);
    res.status(500).json({ error: 'Failed to load demonstration records.' });
  }
});

businessRouter.delete('/demo-data', requireBusiness(['owner']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    await db.transaction(async (tx) => {
      await tx.delete(deliveryOrders).where(and(eq(deliveryOrders.businessId, bizId), eq(deliveryOrders.isDemo, true)));
      await tx.delete(expenses).where(and(eq(expenses.businessId, bizId), eq(expenses.isDemo, true)));
      await tx.delete(payments).where(and(eq(payments.businessId, bizId), eq(payments.isDemo, true)));
      await tx.delete(customers).where(and(eq(customers.businessId, bizId), eq(customers.isDemo, true)));
      await tx.delete(drivers).where(and(eq(drivers.businessId, bizId), eq(drivers.isDemo, true)));
      await tx.delete(vehicles).where(and(eq(vehicles.businessId, bizId), eq(vehicles.isDemo, true)));
    });
    res.json({ message: 'All demonstration records removed.' });
  } catch (error) {
    console.error('[DemoData] DELETE error:', error);
    res.status(500).json({ error: 'Failed to remove demonstration records.' });
  }
});

// ============================================================
// DASHBOARD OVERVIEW (Real PostgreSQL Aggregations)
// ============================================================
businessRouter.get('/dashboard', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = new Date();
    monthStart.setDate(1);
    const monthStartStr = monthStart.toISOString().slice(0, 10);

    const allOrders = await db
      .select()
      .from(deliveryOrders)
      .where(eq(deliveryOrders.businessId, bizId));

    const allPayments = await db
      .select()
      .from(payments)
      .where(and(eq(payments.businessId, bizId), eq(payments.status, 'confirmed')));

    const allExpenses = await db
      .select()
      .from(expenses)
      .where(eq(expenses.businessId, bizId));

    const [driverStats] = await db
      .select({
        active: sql<number>`count(*) filter (where ${drivers.status} = 'active')::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(drivers)
      .where(eq(drivers.businessId, bizId));

    const [vehicleStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        maintenance: sql<number>`count(*) filter (where ${vehicles.status} = 'maintenance')::int`,
      })
      .from(vehicles)
      .where(eq(vehicles.businessId, bizId));

    const totalDeliveriesToday = allOrders.filter((o) => o.scheduledDate === today).length;
    const pendingDeliveries = allOrders.filter((o) => o.status === 'pending').length;
    const inProgressDeliveries = allOrders.filter((o) =>
      ['assigned', 'accepted', 'picked_up', 'in_transit'].includes(o.status),
    ).length;
    const deliveredCount = allOrders.filter((o) => o.status === 'delivered').length;
    const failedCount = allOrders.filter((o) => o.status === 'failed').length;

    const totalRevenue = allPayments.reduce((sum, p) => sum + p.amountKes, 0);
    const orderTotalDue = allOrders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + o.orderValueKes + o.deliveryChargeKes, 0);
    const outstandingPayments = Math.max(0, orderTotalDue - totalRevenue);

    const monthlyExpenses = allExpenses
      .filter((e) => e.expenseDate >= monthStartStr)
      .reduce((sum, e) => sum + e.amountKes, 0);

    // Daily performance for the last 7 days
    const dailyChart: Array<{ date: string; label: string; delivered: number; failed: number; pending: number; revenue: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric' });
      const dayOrders = allOrders.filter((o) => o.scheduledDate === iso);
      const dayRev = allPayments
        .filter((p) => p.createdAt.toISOString().slice(0, 10) === iso)
        .reduce((sum, p) => sum + p.amountKes, 0);
      dailyChart.push({
        date: iso,
        label,
        delivered: dayOrders.filter((o) => o.status === 'delivered').length,
        failed: dayOrders.filter((o) => o.status === 'failed').length,
        pending: dayOrders.filter((o) => !['delivered', 'failed', 'cancelled'].includes(o.status)).length,
        revenue: dayRev,
      });
    }

    // Monthly revenue vs expenses (last 6 months)
    const monthlyChart: Array<{ month: string; revenue: number; expenses: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i, 1);
      const ym = d.toISOString().slice(0, 7);
      const label = d.toLocaleDateString('en-KE', { month: 'short' });
      const rev = allPayments
        .filter((p) => p.createdAt.toISOString().slice(0, 7) === ym)
        .reduce((sum, p) => sum + p.amountKes, 0);
      const exp = allExpenses
        .filter((e) => e.expenseDate.slice(0, 7) === ym)
        .reduce((sum, e) => sum + e.amountKes, 0);
      monthlyChart.push({ month: label, revenue: rev, expenses: exp });
    }

    // Expenses by category
    const expenseByCategoryMap = new Map<string, number>();
    for (const e of allExpenses) {
      expenseByCategoryMap.set(e.category, (expenseByCategoryMap.get(e.category) ?? 0) + e.amountKes);
    }
    const expensesByCategory = Array.from(expenseByCategoryMap.entries()).map(([category, amount]) => ({
      category,
      amount,
    }));

    const successDenominator = deliveredCount + failedCount;
    const successRate = successDenominator > 0 ? Math.round((deliveredCount / successDenominator) * 100) : 0;

    // Weekly trend (last 4 weeks)
    const weeklyChart: Array<{ week: string; total: number; delivered: number }> = [];
    for (let w = 3; w >= 0; w--) {
      const start = new Date();
      start.setDate(start.getDate() - (w * 7 + 6));
      const end = new Date();
      end.setDate(end.getDate() - w * 7);
      const startIso = start.toISOString().slice(0, 10);
      const endIso = end.toISOString().slice(0, 10);
      const wkOrders = allOrders.filter((o) => o.scheduledDate >= startIso && o.scheduledDate <= endIso);
      weeklyChart.push({
        week: `Wk ${4 - w}`,
        total: wkOrders.length,
        delivered: wkOrders.filter((o) => o.status === 'delivered').length,
      });
    }

    const recentOrders = await db
      .select()
      .from(deliveryOrders)
      .where(eq(deliveryOrders.businessId, bizId))
      .orderBy(desc(deliveryOrders.createdAt))
      .limit(6);

    const hasDemoData = allOrders.some((o) => o.isDemo);

    res.json({
      kpis: {
        totalDeliveriesToday,
        totalOrders: allOrders.length,
        pendingDeliveries,
        inProgressDeliveries,
        deliveredCount,
        failedCount,
        successRate,
        totalRevenue,
        outstandingPayments,
        activeDrivers: driverStats?.active ?? 0,
        totalVehicles: vehicleStats?.total ?? 0,
        vehiclesInMaintenance: vehicleStats?.maintenance ?? 0,
        monthlyExpenses,
      },
      charts: {
        daily: dailyChart,
        weekly: weeklyChart,
        monthly: monthlyChart,
        expensesByCategory,
        statusBreakdown: [
          { name: 'Delivered', value: deliveredCount },
          { name: 'In Progress', value: inProgressDeliveries },
          { name: 'Pending', value: pendingDeliveries },
          { name: 'Failed', value: failedCount },
        ],
      },
      recentOrders,
      hasDemoData,
    });
  } catch (error) {
    console.error('[Dashboard] GET error:', error);
    res.status(500).json({ error: 'Failed to load dashboard metrics.' });
  }
});

// ============================================================
// ORDERS MANAGEMENT
// ============================================================
businessRouter.get('/orders', requireBusiness(['owner', 'manager', 'driver']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'] : '';
    const search = typeof req.query['search'] === 'string' ? req.query['search'].toLowerCase().trim() : '';

    let rows = await db
      .select({
        order: deliveryOrders,
        driverName: drivers.fullName,
        driverPhone: drivers.phone,
        vehicleReg: vehicles.registrationNumber,
      })
      .from(deliveryOrders)
      .leftJoin(drivers, eq(deliveryOrders.assignedDriverId, drivers.id))
      .leftJoin(vehicles, eq(deliveryOrders.assignedVehicleId, vehicles.id))
      .where(eq(deliveryOrders.businessId, bizId))
      .orderBy(desc(deliveryOrders.createdAt));

    // Strict Driver Scoping: drivers only see orders assigned to them
    if (req.membership!.role === 'driver') {
      const driverRows = await db
        .select({ id: drivers.id })
        .from(drivers)
        .where(and(eq(drivers.businessId, bizId), eq(drivers.userId, req.dbUser!.id)))
        .limit(1);
      const driverId = driverRows[0]?.id;
      rows = driverId ? rows.filter((r) => r.order.assignedDriverId === driverId) : [];
    }

    if (statusFilter && statusFilter !== 'all') {
      rows = rows.filter((r) => r.order.status === statusFilter);
    }
    if (search) {
      rows = rows.filter(
        (r) =>
          r.order.orderNumber.toLowerCase().includes(search) ||
          r.order.customerName.toLowerCase().includes(search) ||
          r.order.customerPhone.toLowerCase().includes(search) ||
          r.order.deliveryAddress.toLowerCase().includes(search),
      );
    }

    const orderIds = rows.map((r) => r.order.id);
    const pods =
      orderIds.length > 0
        ? await db
            .select({ orderId: proofOfDelivery.orderId, confirmedAt: proofOfDelivery.confirmedAt })
            .from(proofOfDelivery)
            .where(inArray(proofOfDelivery.orderId, orderIds))
        : [];
    const podSet = new Set(pods.map((p) => p.orderId));

    const paidSums =
      orderIds.length > 0
        ? await db
            .select({
              orderId: payments.orderId,
              totalPaid: sql<number>`coalesce(sum(${payments.amountKes}), 0)::int`,
            })
            .from(payments)
            .where(and(inArray(payments.orderId, orderIds), eq(payments.status, 'confirmed')))
            .groupBy(payments.orderId)
        : [];
    const paidMap = new Map(paidSums.map((p) => [p.orderId, p.totalPaid]));

    res.json({
      orders: rows.map((r) => ({
        ...r.order,
        driverName: r.driverName,
        driverPhone: r.driverPhone,
        vehicleReg: r.vehicleReg,
        hasProofOfDelivery: podSet.has(r.order.id),
        paidAmountKes: paidMap.get(r.order.id) ?? 0,
      })),
    });
  } catch (error) {
    console.error('[Orders] GET error:', error);
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

businessRouter.get('/orders/:id', requireBusiness(['owner', 'manager', 'driver']), async (req: AuthRequest, res) => {
  const id = parseId(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }
  try {
    const bizId = req.business!.id;
    const [row] = await db
      .select({
        order: deliveryOrders,
        driverName: drivers.fullName,
        driverPhone: drivers.phone,
        driverLat: drivers.lastLatitude,
        driverLng: drivers.lastLongitude,
        driverConsent: drivers.locationConsentGranted,
        driverLocAt: drivers.lastLocationUpdatedAt,
        vehicleReg: vehicles.registrationNumber,
        vehicleType: vehicles.vehicleType,
      })
      .from(deliveryOrders)
      .leftJoin(drivers, eq(deliveryOrders.assignedDriverId, drivers.id))
      .leftJoin(vehicles, eq(deliveryOrders.assignedVehicleId, vehicles.id))
      .where(and(eq(deliveryOrders.id, id), eq(deliveryOrders.businessId, bizId)))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (req.membership!.role === 'driver') {
      const [drv] = await db
        .select({ id: drivers.id })
        .from(drivers)
        .where(and(eq(drivers.businessId, bizId), eq(drivers.userId, req.dbUser!.id)))
        .limit(1);
      if (!drv || row.order.assignedDriverId !== drv.id) {
        res.status(403).json({ error: 'You can only view orders assigned to you.' });
        return;
      }
    }

    const history = await db
      .select()
      .from(orderStatusHistory)
      .where(and(eq(orderStatusHistory.orderId, id), eq(orderStatusHistory.businessId, bizId)))
      .orderBy(desc(orderStatusHistory.createdAt));

    const [pod] = await db
      .select()
      .from(proofOfDelivery)
      .where(and(eq(proofOfDelivery.orderId, id), eq(proofOfDelivery.businessId, bizId)))
      .limit(1);

    const orderPayments = await db
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, id), eq(payments.businessId, bizId)))
      .orderBy(desc(payments.createdAt));

    res.json({
      order: {
        ...row.order,
        driverName: row.driverName,
        driverPhone: row.driverPhone,
        driverLocation:
          row.driverConsent && row.driverLat !== null && row.driverLng !== null
            ? { lat: row.driverLat, lng: row.driverLng, updatedAt: row.driverLocAt }
            : null,
        vehicleReg: row.vehicleReg,
        vehicleType: row.vehicleType,
      },
      history,
      proofOfDelivery: pod ?? null,
      payments: orderPayments,
    });
  } catch (error) {
    console.error('[Orders] GET detail error:', error);
    res.status(500).json({ error: 'Failed to load order details.' });
  }
});

businessRouter.post('/orders', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const schema = z.object({
    customerId: z.number().int().positive().nullable().optional(),
    customerName: z.string().min(2).max(120),
    customerPhone: z.string().min(6).max(40),
    deliveryAddress: z.string().min(3).max(250),
    deliveryInstructions: z.string().max(400).optional(),
    scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    estimatedWindow: z.string().max(60).optional(),
    deliveryChargeKes: z.number().int().min(0).max(10_000_000),
    orderValueKes: z.number().int().min(0).max(50_000_000),
    paymentMethod: z.enum(['mpesa', 'cash', 'bank_transfer', 'unpaid']),
    assignedDriverId: z.number().int().positive().nullable().optional(),
    assignedVehicleId: z.number().int().positive().nullable().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid order fields.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const limitCheck = await checkMonthlyOrderLimit(bizId);
    if (!limitCheck.ok) {
      res.status(403).json({ error: limitCheck.error });
      return;
    }

    const d = parsed.data;
    const initialStatus = d.assignedDriverId ? 'assigned' : 'pending';

    const created = await db.transaction(async (tx) => {
      let customerId = d.customerId ?? null;
      if (!customerId) {
        const existingCustomer = await tx
          .select({ id: customers.id })
          .from(customers)
          .where(and(eq(customers.businessId, bizId), eq(customers.phone, d.customerPhone)))
          .limit(1);
        if (existingCustomer.length > 0) {
          customerId = existingCustomer[0].id;
        } else {
          const [newCust] = await tx
            .insert(customers)
            .values({
              businessId: bizId,
              name: d.customerName,
              phone: d.customerPhone,
              address: d.deliveryAddress,
            })
            .returning();
          customerId = newCust.id;
        }
      }

      if (d.assignedDriverId) {
        const [validDriver] = await tx
          .select({ id: drivers.id })
          .from(drivers)
          .where(and(eq(drivers.id, d.assignedDriverId), eq(drivers.businessId, bizId)))
          .limit(1);
        if (!validDriver) throw new Error('Selected driver not found in this business.');
      }

      if (d.assignedVehicleId) {
        const [validVehicle] = await tx
          .select({ id: vehicles.id })
          .from(vehicles)
          .where(and(eq(vehicles.id, d.assignedVehicleId), eq(vehicles.businessId, bizId)))
          .limit(1);
        if (!validVehicle) throw new Error('Selected vehicle not found in this business.');
      }

      const [order] = await tx
        .insert(deliveryOrders)
        .values({
          businessId: bizId,
          orderNumber: generateOrderNumber(),
          customerId,
          customerName: d.customerName,
          customerPhone: d.customerPhone,
          deliveryAddress: d.deliveryAddress,
          deliveryInstructions: d.deliveryInstructions ?? '',
          scheduledDate: d.scheduledDate,
          estimatedWindow: d.estimatedWindow ?? '',
          deliveryChargeKes: d.deliveryChargeKes,
          orderValueKes: d.orderValueKes,
          paymentMethod: d.paymentMethod,
          paymentStatus: 'unpaid',
          status: initialStatus,
          assignedDriverId: d.assignedDriverId ?? null,
          assignedVehicleId: d.assignedVehicleId ?? null,
          trackingToken: generateTrackingToken(),
        })
        .returning();

      await tx.insert(orderStatusHistory).values({
        businessId: bizId,
        orderId: order.id,
        previousStatus: null,
        newStatus: initialStatus,
        changedByUserId: req.dbUser!.id,
        changedByName: req.dbUser!.fullName || req.dbUser!.email,
        note: d.assignedDriverId ? 'Order created and assigned to driver' : 'Order created',
      });

      return order;
    });

    if (created.assignedDriverId) {
      await createNotification({
        businessId: bizId,
        category: 'assignment',
        title: `New delivery assigned (${created.orderNumber})`,
        message: `Assigned to deliver to ${created.customerName} at ${created.deliveryAddress}.`,
        relatedOrderId: created.id,
      });
    }

    await logAudit({
      businessId: bizId,
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'ORDER_CREATED',
      entityType: 'order',
      entityId: created.id,
      details: { orderNumber: created.orderNumber, status: created.status },
    });

    res.status(201).json({ order: created });
  } catch (error) {
    console.error('[Orders] POST error:', error);
    const msg = error instanceof Error ? error.message : 'Failed to create order.';
    res.status(500).json({ error: msg });
  }
});

businessRouter.patch('/orders/:id', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const id = parseId(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }
  const schema = z.object({
    customerName: z.string().min(2).max(120).optional(),
    customerPhone: z.string().min(6).max(40).optional(),
    deliveryAddress: z.string().min(3).max(250).optional(),
    deliveryInstructions: z.string().max(400).optional(),
    scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    estimatedWindow: z.string().max(60).optional(),
    deliveryChargeKes: z.number().int().min(0).max(10_000_000).optional(),
    orderValueKes: z.number().int().min(0).max(50_000_000).optional(),
    paymentMethod: z.enum(['mpesa', 'cash', 'bank_transfer', 'unpaid']).optional(),
    assignedDriverId: z.number().int().positive().nullable().optional(),
    assignedVehicleId: z.number().int().positive().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid order updates.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const d = parsed.data;
    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(deliveryOrders)
        .where(and(eq(deliveryOrders.id, id), eq(deliveryOrders.businessId, bizId)))
        .limit(1);
      if (!existing) return null;

      let nextStatus = existing.status;
      if (d.assignedDriverId && existing.status === 'pending') {
        nextStatus = 'assigned';
      }

      const [row] = await tx
        .update(deliveryOrders)
        .set({
          customerName: d.customerName ?? existing.customerName,
          customerPhone: d.customerPhone ?? existing.customerPhone,
          deliveryAddress: d.deliveryAddress ?? existing.deliveryAddress,
          deliveryInstructions: d.deliveryInstructions ?? existing.deliveryInstructions,
          scheduledDate: d.scheduledDate ?? existing.scheduledDate,
          estimatedWindow: d.estimatedWindow ?? existing.estimatedWindow,
          deliveryChargeKes: d.deliveryChargeKes ?? existing.deliveryChargeKes,
          orderValueKes: d.orderValueKes ?? existing.orderValueKes,
          paymentMethod: d.paymentMethod ?? existing.paymentMethod,
          assignedDriverId:
            d.assignedDriverId !== undefined ? d.assignedDriverId : existing.assignedDriverId,
          assignedVehicleId:
            d.assignedVehicleId !== undefined ? d.assignedVehicleId : existing.assignedVehicleId,
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(and(eq(deliveryOrders.id, id), eq(deliveryOrders.businessId, bizId)))
        .returning();

      if (nextStatus !== existing.status || d.assignedDriverId !== existing.assignedDriverId) {
        await tx.insert(orderStatusHistory).values({
          businessId: bizId,
          orderId: id,
          previousStatus: existing.status,
          newStatus: nextStatus,
          changedByUserId: req.dbUser!.id,
          changedByName: req.dbUser!.fullName || req.dbUser!.email,
          note: d.assignedDriverId ? 'Driver/vehicle assignment updated' : 'Order details updated',
        });
      }

      return row;
    });

    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    res.json({ order: updated });
  } catch (error) {
    console.error('[Orders] PATCH error:', error);
    res.status(500).json({ error: 'Failed to update order.' });
  }
});

businessRouter.post(
  '/orders/:id/status',
  requireBusiness(['owner', 'manager', 'driver']),
  async (req: AuthRequest, res) => {
    const id = parseId(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const schema = z.object({
      status: orderStatusEnum,
      note: z.string().max(400).optional(),
      failureReason: z.string().max(300).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid status update.' });
      return;
    }

    try {
      const bizId = req.business!.id;
      const role = req.membership!.role;
      const [existing] = await db
        .select()
        .from(deliveryOrders)
        .where(and(eq(deliveryOrders.id, id), eq(deliveryOrders.businessId, bizId)))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      if (role === 'driver') {
        const [drv] = await db
          .select({ id: drivers.id })
          .from(drivers)
          .where(and(eq(drivers.businessId, bizId), eq(drivers.userId, req.dbUser!.id)))
          .limit(1);
        if (!drv || existing.assignedDriverId !== drv.id) {
          res.status(403).json({ error: 'Drivers can only update their assigned orders.' });
          return;
        }
        if (parsed.data.status === 'cancelled' || parsed.data.status === 'pending') {
          res.status(403).json({ error: 'Only managers or owners can cancel or reset orders.' });
          return;
        }
      }

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(deliveryOrders)
          .set({
            status: parsed.data.status,
            failureReason:
              parsed.data.status === 'failed'
                ? parsed.data.failureReason ?? parsed.data.note ?? ''
                : existing.failureReason,
            updatedAt: new Date(),
          })
          .where(and(eq(deliveryOrders.id, id), eq(deliveryOrders.businessId, bizId)))
          .returning();

        await tx.insert(orderStatusHistory).values({
          businessId: bizId,
          orderId: id,
          previousStatus: existing.status,
          newStatus: parsed.data.status,
          changedByUserId: req.dbUser!.id,
          changedByName: req.dbUser!.fullName || req.dbUser!.email,
          note: parsed.data.note ?? parsed.data.failureReason ?? '',
          latitude: parsed.data.latitude ?? null,
          longitude: parsed.data.longitude ?? null,
        });

        return row;
      });

      const notifMap: Record<string, { cat: string; title: string }> = {
        accepted: { cat: 'accepted', title: `Order ${updated.orderNumber} accepted` },
        delivered: { cat: 'completed', title: `Order ${updated.orderNumber} delivered` },
        failed: { cat: 'failed', title: `Delivery failed: ${updated.orderNumber}` },
      };
      if (notifMap[parsed.data.status]) {
        await createNotification({
          businessId: bizId,
          category: notifMap[parsed.data.status].cat,
          title: notifMap[parsed.data.status].title,
          message:
            parsed.data.note ||
            parsed.data.failureReason ||
            `${updated.customerName} — status changed to ${parsed.data.status.replace('_', ' ')}.`,
          relatedOrderId: updated.id,
        });
      }

      await logAudit({
        businessId: bizId,
        userId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        action: 'ORDER_STATUS_CHANGED',
        entityType: 'order',
        entityId: updated.id,
        details: { from: existing.status, to: parsed.data.status },
      });

      res.json({ order: updated });
    } catch (error) {
      console.error('[Orders] status error:', error);
      res.status(500).json({ error: 'Failed to update order status.' });
    }
  },
);

businessRouter.post(
  '/orders/:id/pod',
  requireBusiness(['owner', 'manager', 'driver']),
  async (req: AuthRequest, res) => {
    const id = parseId(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const schema = z.object({
      recipientName: z.string().min(2).max(120),
      signatureDataUrl: z.string().max(1_500_000).optional(),
      photoDataUrl: z.string().max(2_000_000).optional(),
      deliveryNotes: z.string().max(500).optional(),
      acknowledged: z.boolean().default(true),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid proof of delivery data.' });
      return;
    }

    try {
      const bizId = req.business!.id;
      const safeSig = validateSafeImageDataUrl(parsed.data.signatureDataUrl, 1_500_000);
      const safePhoto = validateSafeImageDataUrl(parsed.data.photoDataUrl, 2_000_000);

      const [existing] = await db
        .select()
        .from(deliveryOrders)
        .where(and(eq(deliveryOrders.id, id), eq(deliveryOrders.businessId, bizId)))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      if (req.membership!.role === 'driver') {
        const [drv] = await db
          .select({ id: drivers.id })
          .from(drivers)
          .where(and(eq(drivers.businessId, bizId), eq(drivers.userId, req.dbUser!.id)))
          .limit(1);
        if (!drv || existing.assignedDriverId !== drv.id) {
          res.status(403).json({ error: 'You can only submit proof for orders assigned to you.' });
          return;
        }
      }

      const result = await db.transaction(async (tx) => {
        const [pod] = await tx
          .insert(proofOfDelivery)
          .values({
            businessId: bizId,
            orderId: id,
            driverId: existing.assignedDriverId,
            recipientName: parsed.data.recipientName,
            signatureDataUrl: safeSig,
            photoDataUrl: safePhoto,
            deliveryNotes: parsed.data.deliveryNotes ?? '',
            acknowledged: parsed.data.acknowledged,
            latitude: parsed.data.latitude ?? null,
            longitude: parsed.data.longitude ?? null,
            confirmedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: proofOfDelivery.orderId,
            set: {
              recipientName: parsed.data.recipientName,
              signatureDataUrl: safeSig,
              photoDataUrl: safePhoto,
              deliveryNotes: parsed.data.deliveryNotes ?? '',
              acknowledged: parsed.data.acknowledged,
              latitude: parsed.data.latitude ?? null,
              longitude: parsed.data.longitude ?? null,
              confirmedAt: new Date(),
            },
          })
          .returning();

        const [order] = await tx
          .update(deliveryOrders)
          .set({ status: 'delivered', updatedAt: new Date() })
          .where(and(eq(deliveryOrders.id, id), eq(deliveryOrders.businessId, bizId)))
          .returning();

        await tx.insert(orderStatusHistory).values({
          businessId: bizId,
          orderId: id,
          previousStatus: existing.status,
          newStatus: 'delivered',
          changedByUserId: req.dbUser!.id,
          changedByName: req.dbUser!.fullName || req.dbUser!.email,
          note: `Proof of delivery captured — received by ${parsed.data.recipientName}`,
          latitude: parsed.data.latitude ?? null,
          longitude: parsed.data.longitude ?? null,
        });

        return { pod, order };
      });

      await createNotification({
        businessId: bizId,
        category: 'completed',
        title: `Delivered: ${existing.orderNumber}`,
        message: `Proof of delivery confirmed by ${parsed.data.recipientName}.`,
        relatedOrderId: id,
      });

      res.status(201).json(result);
    } catch (error) {
      console.error('[PoD] POST error:', error);
      const msg = error instanceof Error ? error.message : 'Failed to save proof of delivery.';
      res.status(400).json({ error: msg });
    }
  },
);

// ============================================================
// DRIVERS & REAL LOCATION SHARING
// ============================================================
businessRouter.get('/drivers', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const rows = await db
      .select({
        driver: drivers,
        vehicleReg: vehicles.registrationNumber,
        vehicleType: vehicles.vehicleType,
      })
      .from(drivers)
      .leftJoin(vehicles, eq(drivers.assignedVehicleId, vehicles.id))
      .where(eq(drivers.businessId, bizId))
      .orderBy(desc(drivers.createdAt));

    const orders = await db
      .select({
        assignedDriverId: deliveryOrders.assignedDriverId,
        status: deliveryOrders.status,
      })
      .from(deliveryOrders)
      .where(eq(deliveryOrders.businessId, bizId));

    const statsMap = new Map<number, { total: number; delivered: number; failed: number; active: number }>();
    for (const o of orders) {
      if (!o.assignedDriverId) continue;
      const cur = statsMap.get(o.assignedDriverId) ?? { total: 0, delivered: 0, failed: 0, active: 0 };
      cur.total++;
      if (o.status === 'delivered') cur.delivered++;
      else if (o.status === 'failed') cur.failed++;
      else if (o.status !== 'cancelled') cur.active++;
      statsMap.set(o.assignedDriverId, cur);
    }

    res.json({
      drivers: rows.map((r) => ({
        ...r.driver,
        vehicleReg: r.vehicleReg,
        vehicleType: r.vehicleType,
        stats: statsMap.get(r.driver.id) ?? { total: 0, delivered: 0, failed: 0, active: 0 },
      })),
    });
  } catch (error) {
    console.error('[Drivers] GET error:', error);
    res.status(500).json({ error: 'Failed to load drivers.' });
  }
});

businessRouter.post('/drivers', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(120),
    phone: z.string().min(6).max(40),
    email: z.string().email().or(z.literal('')).optional(),
    licenseNumber: z.string().min(2).max(60),
    licenseExpiry: z.string().max(20).optional(),
    assignedVehicleId: z.number().int().positive().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid driver details.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const limitCheck = await checkDriverLimit(bizId);
    if (!limitCheck.ok) {
      res.status(403).json({ error: limitCheck.error });
      return;
    }

    const email = (parsed.data.email ?? '').toLowerCase().trim();
    let linkedUserId: number | null = null;
    if (email) {
      const [existingUser] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (existingUser) {
        linkedUserId = existingUser.id;
        await db
          .insert(businessMemberships)
          .values({
            businessId: bizId,
            userId: existingUser.id,
            role: 'driver',
            isActive: true,
          })
          .onConflictDoNothing();
      }
    }

    const [created] = await db
      .insert(drivers)
      .values({
        businessId: bizId,
        userId: linkedUserId,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        email,
        licenseNumber: parsed.data.licenseNumber,
        licenseExpiry: parsed.data.licenseExpiry ?? '',
        assignedVehicleId: parsed.data.assignedVehicleId ?? null,
        status: 'active',
      })
      .returning();

    await logAudit({
      businessId: bizId,
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'DRIVER_REGISTERED',
      entityType: 'driver',
      entityId: created.id,
      details: { fullName: created.fullName },
    });

    res.status(201).json({ driver: created });
  } catch (error) {
    console.error('[Drivers] POST error:', error);
    res.status(500).json({ error: 'Failed to register driver.' });
  }
});

businessRouter.patch('/drivers/:id', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const id = parseId(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid driver ID.' });
    return;
  }
  const schema = z.object({
    fullName: z.string().min(2).max(120).optional(),
    phone: z.string().min(6).max(40).optional(),
    email: z.string().email().or(z.literal('')).optional(),
    licenseNumber: z.string().min(2).max(60).optional(),
    licenseExpiry: z.string().max(20).optional(),
    assignedVehicleId: z.number().int().positive().nullable().optional(),
    status: z.enum(['active', 'inactive']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid driver update.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const [existing] = await db
      .select()
      .from(drivers)
      .where(and(eq(drivers.id, id), eq(drivers.businessId, bizId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Driver not found.' });
      return;
    }

    if (parsed.data.status === 'active' && existing.status !== 'active') {
      const limitCheck = await checkDriverLimit(bizId);
      if (!limitCheck.ok) {
        res.status(403).json({ error: limitCheck.error });
        return;
      }
    }

    const email = parsed.data.email !== undefined ? parsed.data.email.toLowerCase().trim() : existing.email;
    let userId = existing.userId;
    if (email && !userId) {
      const [existingUser] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (existingUser) userId = existingUser.id;
    }

    const [updated] = await db
      .update(drivers)
      .set({
        fullName: parsed.data.fullName ?? existing.fullName,
        phone: parsed.data.phone ?? existing.phone,
        email,
        userId,
        licenseNumber: parsed.data.licenseNumber ?? existing.licenseNumber,
        licenseExpiry: parsed.data.licenseExpiry ?? existing.licenseExpiry,
        assignedVehicleId:
          parsed.data.assignedVehicleId !== undefined
            ? parsed.data.assignedVehicleId
            : existing.assignedVehicleId,
        status: parsed.data.status ?? existing.status,
      })
      .where(and(eq(drivers.id, id), eq(drivers.businessId, bizId)))
      .returning();

    res.json({ driver: updated });
  } catch (error) {
    console.error('[Drivers] PATCH error:', error);
    res.status(500).json({ error: 'Failed to update driver.' });
  }
});

// Real GPS location update — strictly consent-gated, never fabricated
businessRouter.post(
  '/drivers/location',
  requireBusiness(['owner', 'manager', 'driver']),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      driverId: z.number().int().positive().optional(),
      consentGranted: z.boolean(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      accuracy: z.number().min(0).max(50000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid location payload.' });
      return;
    }

    try {
      const bizId = req.business!.id;
      let targetDriverId = parsed.data.driverId;

      if (!targetDriverId || req.membership!.role === 'driver') {
        const [drv] = await db
          .select()
          .from(drivers)
          .where(and(eq(drivers.businessId, bizId), eq(drivers.userId, req.dbUser!.id)))
          .limit(1);
        if (!drv) {
          res.status(404).json({ error: 'No driver profile is linked to this user account.' });
          return;
        }
        targetDriverId = drv.id;
      }

      if (!parsed.data.consentGranted) {
        await db
          .update(drivers)
          .set({
            locationConsentGranted: false,
            lastLatitude: null,
            lastLongitude: null,
            lastLocationAccuracy: null,
            lastLocationUpdatedAt: null,
          })
          .where(and(eq(drivers.id, targetDriverId), eq(drivers.businessId, bizId)));
        res.json({ message: 'Location sharing stopped and coordinates cleared.' });
        return;
      }

      if (parsed.data.latitude === undefined || parsed.data.longitude === undefined) {
        res.status(400).json({ error: 'Valid GPS latitude and longitude are required.' });
        return;
      }

      const [updated] = await db
        .update(drivers)
        .set({
          locationConsentGranted: true,
          lastLatitude: parsed.data.latitude,
          lastLongitude: parsed.data.longitude,
          lastLocationAccuracy: parsed.data.accuracy ?? null,
          lastLocationUpdatedAt: new Date(),
        })
        .where(and(eq(drivers.id, targetDriverId), eq(drivers.businessId, bizId)))
        .returning();

      res.json({ driver: updated });
    } catch (error) {
      console.error('[Drivers] location error:', error);
      res.status(500).json({ error: 'Failed to update location.' });
    }
  },
);

// Driver mobile view: my assigned orders + driver profile
businessRouter.get('/driver-portal', requireBusiness(['owner', 'manager', 'driver']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    let [drv] = await db
      .select()
      .from(drivers)
      .where(and(eq(drivers.businessId, bizId), eq(drivers.userId, req.dbUser!.id)))
      .limit(1);

    // For owners/managers previewing Driver Mobile View, fall back to none unless linked
    const orders = drv
      ? await db
          .select({
            order: deliveryOrders,
            vehicleReg: vehicles.registrationNumber,
          })
          .from(deliveryOrders)
          .leftJoin(vehicles, eq(deliveryOrders.assignedVehicleId, vehicles.id))
          .where(and(eq(deliveryOrders.businessId, bizId), eq(deliveryOrders.assignedDriverId, drv.id)))
          .orderBy(desc(deliveryOrders.createdAt))
      : [];

    res.json({
      driver: drv ?? null,
      orders: orders.map((r) => ({ ...r.order, vehicleReg: r.vehicleReg })),
    });
  } catch (error) {
    console.error('[DriverPortal] GET error:', error);
    res.status(500).json({ error: 'Failed to load driver portal.' });
  }
});

// ============================================================
// VEHICLES & FLEET MANAGEMENT
// ============================================================
businessRouter.get('/vehicles', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const planInfo = await getActiveBusinessPlan(bizId);
    const vehicleRows = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.businessId, bizId))
      .orderBy(desc(vehicles.createdAt));

    const maintRows = await db
      .select()
      .from(maintenanceRecords)
      .where(eq(maintenanceRecords.businessId, bizId))
      .orderBy(desc(maintenanceRecords.serviceDate));

    const vehicleExpenses = await db
      .select({
        vehicleId: expenses.vehicleId,
        category: expenses.category,
        totalKes: sql<number>`coalesce(sum(${expenses.amountKes}), 0)::int`,
        totalLitres: sql<number>`coalesce(sum(${expenses.fuelLitres}), 0)::double precision`,
      })
      .from(expenses)
      .where(eq(expenses.businessId, bizId))
      .groupBy(expenses.vehicleId, expenses.category);

    res.json({
      featureEnabled: planInfo?.plan.includesFleet ?? false,
      planName: planInfo?.plan.name ?? 'Basic',
      vehicles: vehicleRows.map((v) => {
        const exp = vehicleExpenses.filter((e) => e.vehicleId === v.id);
        return {
          ...v,
          totalExpensesKes: exp.reduce((sum, e) => sum + e.totalKes, 0),
          fuelExpensesKes: exp.filter((e) => e.category === 'fuel').reduce((sum, e) => sum + e.totalKes, 0),
          fuelLitres: exp.reduce((sum, e) => sum + (e.totalLitres ?? 0), 0),
          maintenanceCount: maintRows.filter((m) => m.vehicleId === v.id).length,
        };
      }),
      maintenanceRecords: maintRows,
    });
  } catch (error) {
    console.error('[Vehicles] GET error:', error);
    res.status(500).json({ error: 'Failed to load fleet records.' });
  }
});

businessRouter.post('/vehicles', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const schema = z.object({
    registrationNumber: z.string().min(3).max(20),
    vehicleType: z.enum(['motorbike', 'van', 'pickup', 'truck', 'tuk_tuk']),
    makeModel: z.string().max(100).optional(),
    status: z.enum(['available', 'in_use', 'maintenance', 'retired']).optional(),
    lastServiceDate: z.string().max(20).optional(),
    nextServiceDate: z.string().max(20).optional(),
    mileageKm: z.number().int().min(0).max(5_000_000).optional(),
    notes: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid vehicle details.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const planInfo = await getActiveBusinessPlan(bizId);
    if (!planInfo?.plan.includesFleet) {
      res.status(403).json({
        error: 'Fleet management is available on Business (KSh 1,499/mo) and Enterprise plans.',
      });
      return;
    }

    const [created] = await db
      .insert(vehicles)
      .values({
        businessId: bizId,
        registrationNumber: parsed.data.registrationNumber.toUpperCase().trim(),
        vehicleType: parsed.data.vehicleType,
        makeModel: parsed.data.makeModel ?? '',
        status: parsed.data.status ?? 'available',
        lastServiceDate: parsed.data.lastServiceDate ?? '',
        nextServiceDate: parsed.data.nextServiceDate ?? '',
        mileageKm: parsed.data.mileageKm ?? 0,
        notes: parsed.data.notes ?? '',
      })
      .returning();

    res.status(201).json({ vehicle: created });
  } catch (error) {
    console.error('[Vehicles] POST error:', error);
    res.status(500).json({ error: 'Could not register vehicle. Check if plate number already exists.' });
  }
});

businessRouter.patch('/vehicles/:id', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const id = parseId(req.params['id']);
  if (!id) {
    res.status(400).json({ error: 'Invalid vehicle ID.' });
    return;
  }
  const schema = z.object({
    status: z.enum(['available', 'in_use', 'maintenance', 'retired']).optional(),
    mileageKm: z.number().int().min(0).max(5_000_000).optional(),
    nextServiceDate: z.string().max(20).optional(),
    notes: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid vehicle update.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const [existing] = await db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.id, id), eq(vehicles.businessId, bizId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Vehicle not found.' });
      return;
    }

    const [updated] = await db
      .update(vehicles)
      .set({
        status: parsed.data.status ?? existing.status,
        mileageKm: parsed.data.mileageKm ?? existing.mileageKm,
        nextServiceDate: parsed.data.nextServiceDate ?? existing.nextServiceDate,
        notes: parsed.data.notes ?? existing.notes,
      })
      .where(and(eq(vehicles.id, id), eq(vehicles.businessId, bizId)))
      .returning();

    res.json({ vehicle: updated });
  } catch (error) {
    console.error('[Vehicles] PATCH error:', error);
    res.status(500).json({ error: 'Failed to update vehicle.' });
  }
});

businessRouter.post('/maintenance', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const schema = z.object({
    vehicleId: z.number().int().positive(),
    serviceType: z.string().min(2).max(120),
    serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    nextServiceDate: z.string().max(20).optional(),
    costKes: z.number().int().min(0).max(5_000_000),
    vendor: z.string().max(120).optional(),
    mileageKm: z.number().int().min(0).max(5_000_000).optional(),
    notes: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid maintenance record.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const planInfo = await getActiveBusinessPlan(bizId);
    if (!planInfo?.plan.includesFleet) {
      res.status(403).json({ error: 'Upgrade to Business or Enterprise to log maintenance records.' });
      return;
    }

    const record = await db.transaction(async (tx) => {
      const [veh] = await tx
        .select()
        .from(vehicles)
        .where(and(eq(vehicles.id, parsed.data.vehicleId), eq(vehicles.businessId, bizId)))
        .limit(1);
      if (!veh) throw new Error('Vehicle not found.');

      const [created] = await tx
        .insert(maintenanceRecords)
        .values({
          businessId: bizId,
          vehicleId: veh.id,
          serviceType: parsed.data.serviceType,
          serviceDate: parsed.data.serviceDate,
          nextServiceDate: parsed.data.nextServiceDate ?? '',
          costKes: parsed.data.costKes,
          vendor: parsed.data.vendor ?? '',
          mileageKm: parsed.data.mileageKm ?? veh.mileageKm,
          notes: parsed.data.notes ?? '',
        })
        .returning();

      await tx
        .update(vehicles)
        .set({
          lastServiceDate: parsed.data.serviceDate,
          nextServiceDate: parsed.data.nextServiceDate ?? veh.nextServiceDate,
          mileageKm: Math.max(veh.mileageKm, parsed.data.mileageKm ?? 0),
        })
        .where(eq(vehicles.id, veh.id));

      if (parsed.data.costKes > 0) {
        await tx.insert(expenses).values({
          businessId: bizId,
          category: 'maintenance',
          amountKes: parsed.data.costKes,
          expenseDate: parsed.data.serviceDate,
          description: `${veh.registrationNumber}: ${parsed.data.serviceType}`,
          vehicleId: veh.id,
          recordedByUserId: req.dbUser!.id,
        });
      }

      return created;
    });

    res.status(201).json({ record });
  } catch (error) {
    console.error('[Maintenance] POST error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to log maintenance.' });
  }
});

// ============================================================
// EXPENSES
// ============================================================
businessRouter.get('/expenses', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const planInfo = await getActiveBusinessPlan(bizId);
    const rows = await db
      .select({
        expense: expenses,
        vehicleReg: vehicles.registrationNumber,
        driverName: drivers.fullName,
      })
      .from(expenses)
      .leftJoin(vehicles, eq(expenses.vehicleId, vehicles.id))
      .leftJoin(drivers, eq(expenses.driverId, drivers.id))
      .where(eq(expenses.businessId, bizId))
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt));

    const today = new Date().toISOString().slice(0, 10);
    const wkDate = new Date();
    wkDate.setDate(wkDate.getDate() - 6);
    const wkStart = wkDate.toISOString().slice(0, 10);
    const moStart = `${today.slice(0, 7)}-01`;

    const dailyTotal = rows
      .filter((r) => r.expense.expenseDate === today)
      .reduce((s, r) => s + r.expense.amountKes, 0);
    const weeklyTotal = rows
      .filter((r) => r.expense.expenseDate >= wkStart)
      .reduce((s, r) => s + r.expense.amountKes, 0);
    const monthlyTotal = rows
      .filter((r) => r.expense.expenseDate >= moStart)
      .reduce((s, r) => s + r.expense.amountKes, 0);

    res.json({
      featureEnabled: planInfo?.plan.includesExpenses ?? false,
      planName: planInfo?.plan.name ?? 'Basic',
      totals: { daily: dailyTotal, weekly: weeklyTotal, monthly: monthlyTotal },
      expenses: rows.map((r) => ({
        ...r.expense,
        vehicleReg: r.vehicleReg,
        driverName: r.driverName,
      })),
    });
  } catch (error) {
    console.error('[Expenses] GET error:', error);
    res.status(500).json({ error: 'Failed to load expenses.' });
  }
});

businessRouter.post('/expenses', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const schema = z.object({
    category: z.enum(['fuel', 'maintenance', 'driver_payment', 'parking', 'delivery', 'other']),
    amountKes: z.number().int().positive().max(20_000_000),
    expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    description: z.string().min(2).max(250),
    vehicleId: z.number().int().positive().nullable().optional(),
    driverId: z.number().int().positive().nullable().optional(),
    fuelLitres: z.number().min(0).max(5000).nullable().optional(),
    receiptDataUrl: z.string().max(2_000_000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense details.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const planInfo = await getActiveBusinessPlan(bizId);
    if (!planInfo?.plan.includesExpenses) {
      res.status(403).json({
        error: 'Expense tracking is available on Business (KSh 1,499/mo) and Enterprise plans.',
      });
      return;
    }

    const safeReceipt = validateSafeImageDataUrl(parsed.data.receiptDataUrl, 2_000_000);
    const [created] = await db
      .insert(expenses)
      .values({
        businessId: bizId,
        category: parsed.data.category,
        amountKes: parsed.data.amountKes,
        expenseDate: parsed.data.expenseDate,
        description: parsed.data.description,
        vehicleId: parsed.data.vehicleId ?? null,
        driverId: parsed.data.driverId ?? null,
        fuelLitres: parsed.data.fuelLitres ?? null,
        receiptDataUrl: safeReceipt,
        recordedByUserId: req.dbUser!.id,
      })
      .returning();

    res.status(201).json({ expense: created });
  } catch (error) {
    console.error('[Expenses] POST error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to save expense.' });
  }
});

// ============================================================
// PAYMENTS & M-PESA DARAJA INTEGRATION HOOKS
// ============================================================
businessRouter.get('/payments', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const rows = await db
      .select({
        payment: payments,
        orderNumber: deliveryOrders.orderNumber,
        customerName: deliveryOrders.customerName,
      })
      .from(payments)
      .innerJoin(deliveryOrders, eq(payments.orderId, deliveryOrders.id))
      .where(eq(payments.businessId, bizId))
      .orderBy(desc(payments.createdAt));

    const confirmedTotal = rows
      .filter((r) => r.payment.status === 'confirmed')
      .reduce((s, r) => s + r.payment.amountKes, 0);
    const pendingTotal = rows
      .filter((r) => r.payment.status === 'pending_verification')
      .reduce((s, r) => s + r.payment.amountKes, 0);

    const allOrders = await db
      .select()
      .from(deliveryOrders)
      .where(and(eq(deliveryOrders.businessId, bizId), sql`${deliveryOrders.status} != 'cancelled'`));
    const totalExpected = allOrders.reduce((s, o) => s + o.orderValueKes + o.deliveryChargeKes, 0);

    res.json({
      summary: {
        confirmedTotal,
        pendingTotal,
        outstandingTotal: Math.max(0, totalExpected - confirmedTotal),
      },
      mpesaDarajaConfigured: getIntegrationStatus().mpesaDarajaConfigured,
      payments: rows.map((r) => ({
        ...r.payment,
        orderNumber: r.orderNumber,
        customerName: r.customerName,
      })),
    });
  } catch (error) {
    console.error('[Payments] GET error:', error);
    res.status(500).json({ error: 'Failed to load payments.' });
  }
});

businessRouter.post('/payments', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const schema = z.object({
    orderId: z.number().int().positive(),
    amountKes: z.number().int().positive().max(50_000_000),
    method: z.enum(['mpesa', 'cash', 'bank_transfer']),
    reference: z.string().max(80).optional(),
    status: z.enum(['confirmed', 'pending_verification']).optional(),
    notes: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment details.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const d = parsed.data;
    // Security rule: M-Pesa payments are only marked confirmed after provider callback validation,
    // or explicitly confirmed as manual cash/bank reconciliation by the business owner/manager.
    const status =
      d.method === 'mpesa' && !getIntegrationStatus().mpesaDarajaConfigured
        ? d.status ?? 'pending_verification'
        : d.status ?? 'confirmed';

    const result = await db.transaction(async (tx) => {
      const [ord] = await tx
        .select()
        .from(deliveryOrders)
        .where(and(eq(deliveryOrders.id, d.orderId), eq(deliveryOrders.businessId, bizId)))
        .limit(1);
      if (!ord) throw new Error('Order not found.');

      const [payment] = await tx
        .insert(payments)
        .values({
          businessId: bizId,
          orderId: ord.id,
          customerId: ord.customerId,
          amountKes: d.amountKes,
          method: d.method,
          reference: d.reference ?? '',
          status,
          recordedByUserId: req.dbUser!.id,
          verifiedAt: status === 'confirmed' ? new Date() : null,
          notes: d.notes ?? '',
        })
        .returning();

      const [{ totalConfirmed }] = await tx
        .select({ totalConfirmed: sql<number>`coalesce(sum(${payments.amountKes}), 0)::int` })
        .from(payments)
        .where(and(eq(payments.orderId, ord.id), eq(payments.status, 'confirmed')));

      const due = ord.orderValueKes + ord.deliveryChargeKes;
      const nextPayStatus =
        totalConfirmed >= due && due > 0
          ? 'paid'
          : totalConfirmed > 0
            ? 'partial'
            : 'unpaid';

      await tx
        .update(deliveryOrders)
        .set({ paymentStatus: nextPayStatus, paymentMethod: d.method, updatedAt: new Date() })
        .where(eq(deliveryOrders.id, ord.id));

      return { payment, orderNumber: ord.orderNumber, nextPayStatus };
    });

    await createNotification({
      businessId: bizId,
      category: 'payment',
      title: `Payment recorded for ${result.orderNumber}`,
      message: `KSh ${d.amountKes.toLocaleString('en-KE')} via ${d.method.toUpperCase()} (${status.replace('_', ' ')}).`,
      relatedOrderId: d.orderId,
    });

    await logAudit({
      businessId: bizId,
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'PAYMENT_RECORDED',
      entityType: 'payment',
      entityId: result.payment.id,
      details: { orderId: d.orderId, amountKes: d.amountKes, method: d.method, status },
    });

    res.status(201).json(result);
  } catch (error) {
    console.error('[Payments] POST error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to record payment.' });
  }
});

businessRouter.patch('/payments/:id/verify', requireBusiness(['owner']), async (req: AuthRequest, res) => {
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
    const bizId = req.business!.id;
    const updated = await db.transaction(async (tx) => {
      const [pay] = await tx
        .update(payments)
        .set({
          status: parsed.data.status,
          verifiedAt: parsed.data.status === 'confirmed' ? new Date() : null,
        })
        .where(and(eq(payments.id, id), eq(payments.businessId, bizId)))
        .returning();
      if (!pay) return null;

      const [ord] = await tx
        .select()
        .from(deliveryOrders)
        .where(eq(deliveryOrders.id, pay.orderId))
        .limit(1);
      if (ord) {
        const [{ totalConfirmed }] = await tx
          .select({ totalConfirmed: sql<number>`coalesce(sum(${payments.amountKes}), 0)::int` })
          .from(payments)
          .where(and(eq(payments.orderId, ord.id), eq(payments.status, 'confirmed')));
        const due = ord.orderValueKes + ord.deliveryChargeKes;
        const nextStatus =
          totalConfirmed >= due && due > 0 ? 'paid' : totalConfirmed > 0 ? 'partial' : 'unpaid';
        await tx
          .update(deliveryOrders)
          .set({ paymentStatus: nextStatus, updatedAt: new Date() })
          .where(eq(deliveryOrders.id, ord.id));
      }
      return pay;
    });

    if (!updated) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }
    res.json({ payment: updated });
  } catch (error) {
    console.error('[Payments] verify error:', error);
    res.status(500).json({ error: 'Failed to update payment verification status.' });
  }
});

// Honest M-Pesa Daraja STK Push endpoint (never simulates fake success)
businessRouter.post('/payments/mpesa/stk-push', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  if (!getIntegrationStatus().mpesaDarajaConfigured) {
    res.status(503).json({
      error:
        'M-Pesa Daraja API credentials are not configured on this server yet. Add MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, and MPESA_PASSKEY in environment settings, or record the transaction reference as pending verification.',
    });
    return;
  }
  res.status(501).json({
    error: 'Daraja credentials detected. Configure MPESA_CALLBACK_URL to complete live STK Push confirmation.',
  });
});

// ============================================================
// CUSTOMERS
// ============================================================
businessRouter.get('/customers', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const custRows = await db
      .select()
      .from(customers)
      .where(eq(customers.businessId, bizId))
      .orderBy(desc(customers.createdAt));

    const orderRows = await db
      .select()
      .from(deliveryOrders)
      .where(eq(deliveryOrders.businessId, bizId));

    const payRows = await db
      .select()
      .from(payments)
      .where(and(eq(payments.businessId, bizId), eq(payments.status, 'confirmed')));

    res.json({
      customers: custRows.map((c) => {
        const co = orderRows.filter((o) => o.customerId === c.id && o.status !== 'cancelled');
        const billed = co.reduce((s, o) => s + o.orderValueKes + o.deliveryChargeKes, 0);
        const paid = payRows
          .filter((p) => p.customerId === c.id)
          .reduce((s, p) => s + p.amountKes, 0);
        return {
          ...c,
          orderCount: co.length,
          totalBilledKes: billed,
          totalPaidKes: paid,
          outstandingKes: Math.max(0, billed - paid),
        };
      }),
    });
  } catch (error) {
    console.error('[Customers] GET error:', error);
    res.status(500).json({ error: 'Failed to load customers.' });
  }
});

businessRouter.post('/customers', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    phone: z.string().min(6).max(40),
    email: z.string().email().or(z.literal('')).optional(),
    address: z.string().min(3).max(250),
    notes: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid customer details.' });
    return;
  }

  try {
    const [created] = await db
      .insert(customers)
      .values({
        businessId: req.business!.id,
        name: parsed.data.name,
        phone: parsed.data.phone,
        email: parsed.data.email ?? '',
        address: parsed.data.address,
        notes: parsed.data.notes ?? '',
      })
      .returning();
    res.status(201).json({ customer: created });
  } catch (error) {
    console.error('[Customers] POST error:', error);
    res.status(500).json({ error: 'Failed to save customer.' });
  }
});

// ============================================================
// NOTIFICATIONS
// ============================================================
businessRouter.get('/notifications', requireBusiness(['owner', 'manager', 'driver']), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.businessId, req.business!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    res.json({
      notifications: rows,
      unreadCount: rows.filter((n) => !n.isRead).length,
      integrations: getIntegrationStatus(),
    });
  } catch (error) {
    console.error('[Notifications] GET error:', error);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

businessRouter.post('/notifications/read-all', requireBusiness(['owner', 'manager', 'driver']), async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.businessId, req.business!.id));
    res.json({ message: 'All notifications marked as read.' });
  } catch (error) {
    console.error('[Notifications] read-all error:', error);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// ============================================================
// REPORTS & CSV EXPORT
// ============================================================
businessRouter.get('/reports', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const planInfo = await getActiveBusinessPlan(bizId);
    const fromDate = typeof req.query['from'] === 'string' ? req.query['from'] : '2020-01-01';
    const toDate = typeof req.query['to'] === 'string' ? req.query['to'] : '2099-12-31';

    const orders = await db
      .select({
        order: deliveryOrders,
        driverName: drivers.fullName,
        vehicleReg: vehicles.registrationNumber,
      })
      .from(deliveryOrders)
      .leftJoin(drivers, eq(deliveryOrders.assignedDriverId, drivers.id))
      .leftJoin(vehicles, eq(deliveryOrders.assignedVehicleId, vehicles.id))
      .where(
        and(
          eq(deliveryOrders.businessId, bizId),
          gte(deliveryOrders.scheduledDate, fromDate),
          sql`${deliveryOrders.scheduledDate} <= ${toDate}`,
        ),
      )
      .orderBy(desc(deliveryOrders.scheduledDate));

    const payRows = await db
      .select()
      .from(payments)
      .where(and(eq(payments.businessId, bizId), eq(payments.status, 'confirmed')));

    const expRows = await db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.businessId, bizId),
          gte(expenses.expenseDate, fromDate),
          sql`${expenses.expenseDate} <= ${toDate}`,
        ),
      );

    const driverPerfMap = new Map<string, { name: string; total: number; delivered: number; failed: number; valueKes: number }>();
    for (const r of orders) {
      const name = r.driverName ?? 'Unassigned';
      const cur = driverPerfMap.get(name) ?? { name, total: 0, delivered: 0, failed: 0, valueKes: 0 };
      cur.total++;
      if (r.order.status === 'delivered') {
        cur.delivered++;
        cur.valueKes += r.order.orderValueKes + r.order.deliveryChargeKes;
      } else if (r.order.status === 'failed') {
        cur.failed++;
      }
      driverPerfMap.set(name, cur);
    }

    const totalRevenue = payRows.reduce((s, p) => s + p.amountKes, 0);
    const totalExpenses = expRows.reduce((s, e) => s + e.amountKes, 0);
    const totalOrders = orders.length;
    const delivered = orders.filter((r) => r.order.status === 'delivered').length;
    const failed = orders.filter((r) => r.order.status === 'failed').length;

    res.json({
      advancedEnabled: planInfo?.plan.includesAdvancedReports ?? false,
      planName: planInfo?.plan.name ?? 'Basic',
      summary: {
        totalOrders,
        delivered,
        failed,
        successRate: delivered + failed > 0 ? Math.round((delivered / (delivered + failed)) * 100) : 0,
        totalRevenue,
        totalExpenses,
        netOperatingMarginKes: totalRevenue - totalExpenses,
      },
      driverPerformance: Array.from(driverPerfMap.values()),
      failedOrders: orders
        .filter((r) => r.order.status === 'failed')
        .map((r) => ({
          orderNumber: r.order.orderNumber,
          customerName: r.order.customerName,
          scheduledDate: r.order.scheduledDate,
          driverName: r.driverName ?? 'Unassigned',
          reason: r.order.failureReason || 'Not specified',
        })),
      orders: orders.map((r) => ({
        orderNumber: r.order.orderNumber,
        scheduledDate: r.order.scheduledDate,
        customerName: r.order.customerName,
        customerPhone: r.order.customerPhone,
        deliveryAddress: r.order.deliveryAddress,
        status: r.order.status,
        paymentStatus: r.order.paymentStatus,
        orderValueKes: r.order.orderValueKes,
        deliveryChargeKes: r.order.deliveryChargeKes,
        driverName: r.driverName ?? 'Unassigned',
        vehicleReg: r.vehicleReg ?? 'Unassigned',
      })),
    });
  } catch (error) {
    console.error('[Reports] GET error:', error);
    res.status(500).json({ error: 'Failed to generate report.' });
  }
});

businessRouter.get('/reports/export.csv', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const rows = await db
      .select({
        order: deliveryOrders,
        driverName: drivers.fullName,
        vehicleReg: vehicles.registrationNumber,
      })
      .from(deliveryOrders)
      .leftJoin(drivers, eq(deliveryOrders.assignedDriverId, drivers.id))
      .leftJoin(vehicles, eq(deliveryOrders.assignedVehicleId, vehicles.id))
      .where(eq(deliveryOrders.businessId, bizId))
      .orderBy(desc(deliveryOrders.scheduledDate));

    const header = [
      'Order Number',
      'Date',
      'Customer',
      'Phone',
      'Address',
      'Status',
      'Order Value (KES)',
      'Delivery Charge (KES)',
      'Payment Status',
      'Driver',
      'Vehicle',
    ].join(',');

    const lines = rows.map((r) =>
      [
        r.order.orderNumber,
        r.order.scheduledDate,
        r.order.customerName,
        r.order.customerPhone,
        r.order.deliveryAddress,
        r.order.status,
        r.order.orderValueKes,
        r.order.deliveryChargeKes,
        r.order.paymentStatus,
        r.driverName ?? '',
        r.vehicleReg ?? '',
      ]
        .map(csvCell)
        .join(','),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="dispatchpro-report-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send([header, ...lines].join('\n'));
  } catch (error) {
    console.error('[Reports] CSV export error:', error);
    res.status(500).json({ error: 'Failed to export CSV report.' });
  }
});

// ============================================================
// SUBSCRIPTION MANAGEMENT
// ============================================================
businessRouter.get('/subscription', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const active = await getActiveBusinessPlan(bizId);
    const plans = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isActive, true))
      .orderBy(subscriptionPlans.sortOrder);

    const history = await db
      .select({
        payment: subscriptionPayments,
        planName: subscriptionPlans.name,
      })
      .from(subscriptionPayments)
      .innerJoin(subscriptionPlans, eq(subscriptionPayments.planId, subscriptionPlans.id))
      .where(eq(subscriptionPayments.businessId, bizId))
      .orderBy(desc(subscriptionPayments.createdAt));

    const [{ activeDrivers }] = await db
      .select({ activeDrivers: sql<number>`count(*)::int` })
      .from(drivers)
      .where(and(eq(drivers.businessId, bizId), eq(drivers.status, 'active')));

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [{ monthlyOrders }] = await db
      .select({ monthlyOrders: sql<number>`count(*)::int` })
      .from(deliveryOrders)
      .where(and(eq(deliveryOrders.businessId, bizId), gte(deliveryOrders.createdAt, monthStart)));

    res.json({
      subscription: active
        ? {
            id: active.subscription.id,
            status: active.subscription.status,
            currentPeriodStart: active.subscription.currentPeriodStart,
            currentPeriodEnd: active.subscription.currentPeriodEnd,
            autoRenew: active.subscription.autoRenew,
            plan: serializePlan(active.plan),
          }
        : null,
      usage: { activeDrivers, monthlyOrders },
      plans: plans.map(serializePlan),
      paymentHistory: history.map((h) => ({ ...h.payment, planName: h.planName })),
    });
  } catch (error) {
    console.error('[Subscription] GET error:', error);
    res.status(500).json({ error: 'Failed to load subscription details.' });
  }
});

businessRouter.post('/subscription/change', requireBusiness(['owner']), async (req: AuthRequest, res) => {
  const schema = z.object({
    planSlug: z.enum(['basic', 'business', 'enterprise']),
    method: z.enum(['mpesa', 'bank_transfer', 'cash']).default('mpesa'),
    reference: z.string().min(3).max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid plan selection.' });
    return;
  }

  try {
    const bizId = req.business!.id;
    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.slug, parsed.data.planSlug))
      .limit(1);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [sub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.businessId, bizId))
        .limit(1);
      if (!sub) throw new Error('Subscription record not found.');

      const end = new Date();
      end.setMonth(end.getMonth() + 1);

      const [updatedSub] = await tx
        .update(subscriptions)
        .set({
          planId: plan.id,
          status: 'active',
          currentPeriodStart: new Date(),
          currentPeriodEnd: end,
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.id, sub.id))
        .returning();

      let paymentRecord = null;
      if (parsed.data.reference) {
        const [p] = await tx
          .insert(subscriptionPayments)
          .values({
            businessId: bizId,
            subscriptionId: sub.id,
            planId: plan.id,
            amountKes: plan.priceKes,
            method: parsed.data.method,
            reference: parsed.data.reference,
            status: 'pending_verification',
            notes: `Plan change to ${plan.name} — awaiting billing verification.`,
          })
          .returning();
        paymentRecord = p;
      }

      return { updatedSub, paymentRecord };
    });

    await logAudit({
      businessId: bizId,
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      action: 'SUBSCRIPTION_CHANGED',
      entityType: 'subscription',
      entityId: result.updatedSub.id,
      details: { plan: plan.slug, reference: parsed.data.reference ?? null },
    });

    res.json({
      subscription: { ...result.updatedSub, plan: serializePlan(plan) },
      paymentRecord: result.paymentRecord,
    });
  } catch (error) {
    console.error('[Subscription] change error:', error);
    res.status(500).json({ error: 'Failed to update subscription plan.' });
  }
});

// Real map tracking snapshot for the business
businessRouter.get('/tracking', requireBusiness(['owner', 'manager']), async (req: AuthRequest, res) => {
  try {
    const bizId = req.business!.id;
    const driverRows = await db
      .select({
        id: drivers.id,
        fullName: drivers.fullName,
        phone: drivers.phone,
        status: drivers.status,
        locationConsentGranted: drivers.locationConsentGranted,
        lastLatitude: drivers.lastLatitude,
        lastLongitude: drivers.lastLongitude,
        lastLocationAccuracy: drivers.lastLocationAccuracy,
        lastLocationUpdatedAt: drivers.lastLocationUpdatedAt,
        vehicleReg: vehicles.registrationNumber,
        vehicleType: vehicles.vehicleType,
      })
      .from(drivers)
      .leftJoin(vehicles, eq(drivers.assignedVehicleId, vehicles.id))
      .where(eq(drivers.businessId, bizId));

    const activeOrders = await db
      .select({
        id: deliveryOrders.id,
        orderNumber: deliveryOrders.orderNumber,
        customerName: deliveryOrders.customerName,
        deliveryAddress: deliveryOrders.deliveryAddress,
        status: deliveryOrders.status,
        assignedDriverId: deliveryOrders.assignedDriverId,
        trackingToken: deliveryOrders.trackingToken,
        estimatedWindow: deliveryOrders.estimatedWindow,
      })
      .from(deliveryOrders)
      .where(
        and(
          eq(deliveryOrders.businessId, bizId),
          inArray(deliveryOrders.status, ['assigned', 'accepted', 'picked_up', 'in_transit']),
        ),
      )
      .orderBy(desc(deliveryOrders.updatedAt));

    res.json({
      drivers: driverRows.map((d) => ({
        ...d,
        hasRealLocation:
          d.locationConsentGranted && d.lastLatitude !== null && d.lastLongitude !== null,
      })),
      activeOrders,
    });
  } catch (error) {
    console.error('[Tracking] GET error:', error);
    res.status(500).json({ error: 'Failed to load tracking view.' });
  }
});
