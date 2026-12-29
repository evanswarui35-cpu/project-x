import crypto from 'node:crypto';
import { eq, and, sql, gte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  subscriptionPlans,
  subscriptions,
  auditLogs,
  notifications,
  drivers,
  deliveryOrders,
  payments,
  customers,
  vehicles,
  expenses,
  maintenanceRecords,
  orderStatusHistory,
  proofOfDelivery,
} from '../db/schema.ts';

export const DEFAULT_PLANS = [
  {
    slug: 'basic',
    name: 'Basic',
    description: 'For solo operators and small teams replacing notebooks and WhatsApp chats.',
    priceKes: 799,
    maxDrivers: 2,
    maxMonthlyDeliveries: 100,
    featuresJson: JSON.stringify([
      'Up to 2 drivers',
      'Up to 100 deliveries monthly',
      'Order management & status history',
      'Customer database & tracking links',
      'Basic delivery & payment reports',
    ]),
    includesFleet: false,
    includesExpenses: false,
    includesAdvancedReports: false,
    isActive: true,
    sortOrder: 1,
  },
  {
    slug: 'business',
    name: 'Business',
    description: 'For growing water, gas, courier, and retail delivery operations.',
    priceKes: 1499,
    maxDrivers: 10,
    maxMonthlyDeliveries: 1000,
    featuresJson: JSON.stringify([
      'Up to 10 drivers',
      'Up to 1,000 deliveries monthly',
      'Vehicle & fleet maintenance tracking',
      'Fuel & operational expense ledger',
      'Advanced financial & CSV/PDF reports',
    ]),
    includesFleet: true,
    includesExpenses: true,
    includesAdvancedReports: true,
    isActive: true,
    sortOrder: 2,
  },
  {
    slug: 'enterprise',
    name: 'Enterprise',
    description: 'For distributors and regional fleets needing full operational control.',
    priceKes: 2999,
    maxDrivers: 30,
    maxMonthlyDeliveries: 10000,
    featuresJson: JSON.stringify([
      'Up to 30 drivers',
      'Up to 10,000 deliveries monthly',
      'Full fleet, expense & analytics suite',
      'Multi-manager role permissions',
      'Priority support & audit exports',
    ]),
    includesFleet: true,
    includesExpenses: true,
    includesAdvancedReports: true,
    isActive: true,
    sortOrder: 3,
  },
];

let plansSeeded = false;

export async function ensurePlansSeeded() {
  if (plansSeeded) return;
  try {
    const existing = await db.select().from(subscriptionPlans).limit(1);
    if (existing.length === 0) {
      for (const plan of DEFAULT_PLANS) {
        await db.insert(subscriptionPlans).values(plan).onConflictDoNothing();
      }
    }
    plansSeeded = true;
  } catch (error) {
    console.error('[Seed] Failed ensuring subscription plans:', error);
  }
}

export function serializePlan(row: typeof subscriptionPlans.$inferSelect) {
  let features: string[] = [];
  try {
    const parsed = JSON.parse(row.featuresJson);
    if (Array.isArray(parsed)) features = parsed.map(String);
  } catch {
    features = [];
  }
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    priceKes: row.priceKes,
    maxDrivers: row.maxDrivers,
    maxMonthlyDeliveries: row.maxMonthlyDeliveries,
    features,
    includesFleet: row.includesFleet,
    includesExpenses: row.includesExpenses,
    includesAdvancedReports: row.includesAdvancedReports,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

export function generateOrderNumber(): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `DP-${y}${m}${d}-${rand}`;
}

export function generateTrackingToken(): string {
  return crypto.randomBytes(12).toString('base64url');
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) +
    '-' +
    crypto.randomBytes(2).toString('hex')
  );
}

export function getIntegrationStatus() {
  return {
    mpesaDarajaConfigured: Boolean(
      process.env['MPESA_CONSUMER_KEY'] &&
        process.env['MPESA_CONSUMER_SECRET'] &&
        process.env['MPESA_SHORTCODE'] &&
        process.env['MPESA_PASSKEY'],
    ),
    smsConfigured: Boolean(process.env['AT_API_KEY'] && process.env['AT_USERNAME']),
    emailConfigured: Boolean(process.env['SMTP_HOST'] && process.env['SMTP_USER']),
    whatsappConfigured: Boolean(
      process.env['WHATSAPP_ACCESS_TOKEN'] && process.env['WHATSAPP_PHONE_NUMBER_ID'],
    ),
  };
}

export async function logAudit(params: {
  businessId?: number | null;
  userId?: number | null;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: Record<string, unknown>;
  ipAddress?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      businessId: params.businessId ?? null,
      userId: params.userId ?? null,
      actorEmail: params.actorEmail ?? '',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined ? String(params.entityId) : '',
      detailsJson: JSON.stringify(params.details ?? {}),
      ipAddress: params.ipAddress ?? '',
    });
  } catch (error) {
    console.error('[Audit] Failed writing audit log:', error);
  }
}

export async function createNotification(params: {
  businessId?: number | null;
  userId?: number | null;
  category: string;
  title: string;
  message: string;
  channel?: 'in_app' | 'sms' | 'email' | 'whatsapp';
  relatedOrderId?: number | null;
}) {
  const channel = params.channel ?? 'in_app';
  const integrations = getIntegrationStatus();
  let deliveryStatus = 'in_app_delivered';

  if (channel === 'sms' && !integrations.smsConfigured) {
    deliveryStatus = 'queued_provider_not_configured';
  } else if (channel === 'email' && !integrations.emailConfigured) {
    deliveryStatus = 'queued_provider_not_configured';
  } else if (channel === 'whatsapp' && !integrations.whatsappConfigured) {
    deliveryStatus = 'queued_provider_not_configured';
  }

  try {
    await db.insert(notifications).values({
      businessId: params.businessId ?? null,
      userId: params.userId ?? null,
      category: params.category,
      title: params.title,
      message: params.message,
      channel,
      deliveryStatus,
      relatedOrderId: params.relatedOrderId ?? null,
    });
  } catch (error) {
    console.error('[Notification] Failed creating notification:', error);
  }
}

export async function getActiveBusinessPlan(businessId: number) {
  const rows = await db
    .select({
      subscription: subscriptions,
      plan: subscriptionPlans,
    })
    .from(subscriptions)
    .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
    .where(eq(subscriptions.businessId, businessId))
    .limit(1);

  if (rows.length === 0) return null;
  const sub = rows[0].subscription;
  const isExpired = sub.currentPeriodEnd.getTime() < Date.now() && sub.status === 'active';
  return {
    subscription: {
      ...sub,
      status: isExpired ? 'expired' : sub.status,
    },
    plan: rows[0].plan,
  };
}

export async function checkMonthlyOrderLimit(businessId: number): Promise<{ ok: boolean; error?: string; count: number; limit: number }> {
  const active = await getActiveBusinessPlan(businessId);
  if (!active) return { ok: false, error: 'No active subscription plan found.', count: 0, limit: 0 };
  if (active.subscription.status !== 'active') {
    return { ok: false, error: 'Your subscription is expired. Renew your plan to create new orders.', count: 0, limit: active.plan.maxMonthlyDeliveries };
  }
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(deliveryOrders)
    .where(and(eq(deliveryOrders.businessId, businessId), gte(deliveryOrders.createdAt, monthStart)));

  if (count >= active.plan.maxMonthlyDeliveries) {
    return {
      ok: false,
      error: `Monthly limit reached (${count}/${active.plan.maxMonthlyDeliveries} orders on ${active.plan.name}). Upgrade your plan to add more.`,
      count,
      limit: active.plan.maxMonthlyDeliveries,
    };
  }
  return { ok: true, count, limit: active.plan.maxMonthlyDeliveries };
}

export async function checkDriverLimit(businessId: number): Promise<{ ok: boolean; error?: string; count: number; limit: number }> {
  const active = await getActiveBusinessPlan(businessId);
  if (!active) return { ok: false, error: 'No active subscription plan found.', count: 0, limit: 0 };
  if (active.subscription.status !== 'active') {
    return { ok: false, error: 'Your subscription is expired. Renew your plan to register drivers.', count: 0, limit: active.plan.maxDrivers };
  }
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(drivers)
    .where(and(eq(drivers.businessId, businessId), eq(drivers.status, 'active')));

  if (count >= active.plan.maxDrivers) {
    return {
      ok: false,
      error: `Driver limit reached (${count}/${active.plan.maxDrivers} active drivers on ${active.plan.name}). Upgrade your plan to register more.`,
      count,
      limit: active.plan.maxDrivers,
    };
  }
  return { ok: true, count, limit: active.plan.maxDrivers };
}

// Validate optional image/signature data URLs safely (no SVG script injection, bounded size)
export function validateSafeImageDataUrl(value: string | undefined | null, maxBytes = 1_500_000): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const allowedPrefixes = [
    'data:image/png;base64,',
    'data:image/jpeg;base64,',
    'data:image/jpg;base64,',
    'data:image/webp;base64,',
  ];
  if (!allowedPrefixes.some((p) => trimmed.startsWith(p))) {
    throw new Error('Only PNG, JPEG, or WebP image uploads are allowed.');
  }
  if (trimmed.length > maxBytes) {
    throw new Error('Uploaded file is too large. Please upload a smaller image (under 1 MB).');
  }
  return trimmed;
}

export function csvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

// Seed clearly flagged Kenyan demonstration data for a single business
export async function seedBusinessDemoData(businessId: number, ownerUserId: number, ownerEmail: string) {
  const existingDemo = await db
    .select({ id: deliveryOrders.id })
    .from(deliveryOrders)
    .where(and(eq(deliveryOrders.businessId, businessId), eq(deliveryOrders.isDemo, true)))
    .limit(1);

  if (existingDemo.length > 0) {
    return { alreadyLoaded: true };
  }

  const dayOffset = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };

  await db.transaction(async (tx) => {
    const insertedVehicles = await tx
      .insert(vehicles)
      .values([
        {
          businessId,
          registrationNumber: 'KDG 412B',
          vehicleType: 'van',
          makeModel: 'Toyota Hiace Cargo',
          status: 'in_use',
          lastServiceDate: dayOffset(-40),
          nextServiceDate: dayOffset(12),
          mileageKm: 64200,
          notes: 'Demo: Main Westlands & Kilimani route van',
          isDemo: true,
        },
        {
          businessId,
          registrationNumber: 'KMFP 884J',
          vehicleType: 'motorbike',
          makeModel: 'Roam Air Electric',
          status: 'in_use',
          lastServiceDate: dayOffset(-25),
          nextServiceDate: dayOffset(45),
          mileageKm: 18400,
          notes: 'Demo: Express parcel courier bike',
          isDemo: true,
        },
        {
          businessId,
          registrationNumber: 'KCT 903R',
          vehicleType: 'pickup',
          makeModel: 'Isuzu D-Max Flatbed',
          status: 'available',
          lastServiceDate: dayOffset(-80),
          nextServiceDate: dayOffset(5),
          mileageKm: 92850,
          notes: 'Demo: Bulk gas & 20L water bottle carrier',
          isDemo: true,
        },
      ])
      .onConflictDoNothing()
      .returning();

    const bizVehicles =
      insertedVehicles.length > 0
        ? insertedVehicles
        : await tx.select().from(vehicles).where(eq(vehicles.businessId, businessId)).limit(3);

    const insertedDrivers = await tx
      .insert(drivers)
      .values([
        {
          businessId,
          userId: null,
          fullName: 'Samuel Mwangi (Demo)',
          phone: '+254 712 340 118',
          email: '',
          licenseNumber: 'DL-KE-884120',
          licenseExpiry: dayOffset(260),
          assignedVehicleId: bizVehicles[0]?.id ?? null,
          status: 'active',
          locationConsentGranted: false,
          isDemo: true,
        },
        {
          businessId,
          userId: null,
          fullName: 'Grace Njeri (Demo)',
          phone: '+254 722 908 441',
          email: '',
          licenseNumber: 'DL-KE-773915',
          licenseExpiry: dayOffset(195),
          assignedVehicleId: bizVehicles[1]?.id ?? null,
          status: 'active',
          locationConsentGranted: false,
          isDemo: true,
        },
      ])
      .returning();

    const insertedCustomers = await tx
      .insert(customers)
      .values([
        {
          businessId,
          name: 'Kilimani Fresh Mart',
          phone: '+254 700 411 290',
          email: 'orders@kilimanifresh.example',
          address: 'Argwings Kodhek Rd, Kilimani, Nairobi',
          notes: 'Demo customer — gate code #44B, prefers morning slot',
          isDemo: true,
        },
        {
          businessId,
          name: 'Wanjiku Kamau',
          phone: '+254 718 552 034',
          email: 'wanjiku.k@example.co.ke',
          address: 'Rhapta Rd, Westlands, Nairobi',
          notes: 'Demo customer — 13kg LPG refill recurring monthly',
          isDemo: true,
        },
        {
          businessId,
          name: 'Karen Heights Suites',
          phone: '+254 733 619 882',
          email: 'procurement@karenheights.example',
          address: 'Bogani Rd, Karen, Nairobi',
          notes: 'Demo customer — 20L water dispensers every Monday',
          isDemo: true,
        },
        {
          businessId,
          name: 'Syokimau Hardware Depot',
          phone: '+254 720 112 765',
          email: 'dispatch@syokimauhd.example',
          address: 'Mombasa Rd, Syokimau, Machakos',
          notes: 'Demo customer — bulk deliveries, contact caretaker',
          isDemo: true,
        },
        {
          businessId,
          name: 'Lavington Green Cafe',
          phone: '+254 791 304 512',
          email: 'manager@lavingtoncafe.example',
          address: 'James Gichuru Rd, Lavington, Nairobi',
          notes: 'Demo customer — pays via M-Pesa Till on arrival',
          isDemo: true,
        },
      ])
      .returning();

    const orderSeeds = [
      { day: -5, cust: 0, drv: 0, veh: 0, val: 14500, chg: 800, method: 'mpesa', payStatus: 'paid', status: 'delivered', addr: 'Argwings Kodhek Rd, Kilimani', note: '12x 20L purified water bottles' },
      { day: -4, cust: 1, drv: 1, veh: 1, val: 3100, chg: 350, method: 'cash', payStatus: 'paid', status: 'delivered', addr: 'Rhapta Rd, Westlands', note: '13kg LPG gas refill' },
      { day: -3, cust: 2, drv: 0, veh: 0, val: 22400, chg: 1200, method: 'bank_transfer', payStatus: 'paid', status: 'delivered', addr: 'Bogani Rd, Karen', note: '20x 20L dispensers + 2 ceramic stands' },
      { day: -2, cust: 3, drv: 0, veh: 2, val: 18500, chg: 1500, method: 'mpesa', payStatus: 'partial', status: 'delivered', addr: 'Mombasa Rd, Syokimau', note: '6x 50kg cylinder racks' },
      { day: -1, cust: 4, drv: 1, veh: 1, val: 6200, chg: 450, method: 'unpaid', payStatus: 'unpaid', status: 'failed', addr: 'James Gichuru Rd, Lavington', note: 'Customer premises closed; reschedule tomorrow' },
      { day: 0, cust: 0, drv: 0, veh: 0, val: 9800, chg: 600, method: 'mpesa', payStatus: 'paid', status: 'delivered', addr: 'Argwings Kodhek Rd, Kilimani', note: '8x 20L water refill batch' },
      { day: 0, cust: 1, drv: 1, veh: 1, val: 4500, chg: 400, method: 'mpesa', payStatus: 'unpaid', status: 'in_transit', addr: 'Rhapta Rd, Westlands', note: '2x 6kg gas canisters + regulator' },
      { day: 0, cust: 2, drv: 0, veh: 0, val: 12000, chg: 900, method: 'bank_transfer', payStatus: 'unpaid', status: 'assigned', addr: 'Bogani Rd, Karen', note: 'Weekly bottled water replenishment' },
      { day: 0, cust: 4, drv: null, veh: null, val: 7600, chg: 500, method: 'unpaid', payStatus: 'unpaid', status: 'pending', addr: 'James Gichuru Rd, Lavington', note: 'Urgent parcel + espresso beans delivery' },
    ];

    const createdOrders = [];
    for (const s of orderSeeds) {
      const [ord] = await tx
        .insert(deliveryOrders)
        .values({
          businessId,
          orderNumber: generateOrderNumber(),
          customerId: insertedCustomers[s.cust]?.id ?? null,
          customerName: insertedCustomers[s.cust].name,
          customerPhone: insertedCustomers[s.cust].phone,
          deliveryAddress: s.addr,
          deliveryInstructions: s.note,
          scheduledDate: dayOffset(s.day),
          estimatedWindow: '09:00 – 12:00',
          deliveryChargeKes: s.chg,
          orderValueKes: s.val,
          paymentMethod: s.method,
          paymentStatus: s.payStatus,
          status: s.status,
          assignedDriverId: s.drv !== null ? insertedDrivers[s.drv]?.id ?? null : null,
          assignedVehicleId: s.veh !== null ? bizVehicles[s.veh]?.id ?? null : null,
          trackingToken: generateTrackingToken(),
          failureReason: s.status === 'failed' ? 'Premises closed on first attempt' : '',
          isDemo: true,
        })
        .returning();
      createdOrders.push({ ord, seed: s });

      await tx.insert(orderStatusHistory).values({
        businessId,
        orderId: ord.id,
        previousStatus: null,
        newStatus: 'pending',
        changedByUserId: ownerUserId,
        changedByName: 'Demo Seed',
        note: 'Sample demonstration order created',
      });

      if (s.status !== 'pending') {
        await tx.insert(orderStatusHistory).values({
          businessId,
          orderId: ord.id,
          previousStatus: 'pending',
          newStatus: s.status,
          changedByUserId: ownerUserId,
          changedByName: 'Demo Seed',
          note: s.status === 'failed' ? 'Premises closed on first attempt' : `Sample status: ${s.status}`,
        });
      }

      if (s.status === 'delivered') {
        await tx.insert(proofOfDelivery).values({
          businessId,
          orderId: ord.id,
          driverId: s.drv !== null ? insertedDrivers[s.drv]?.id ?? null : null,
          recipientName: insertedCustomers[s.cust].name,
          deliveryNotes: 'Demo proof of delivery confirmation.',
          acknowledged: true,
        });
      }

      if (s.payStatus === 'paid') {
        await tx.insert(payments).values({
          businessId,
          orderId: ord.id,
          customerId: insertedCustomers[s.cust]?.id ?? null,
          amountKes: s.val + s.chg,
          method: s.method === 'unpaid' ? 'cash' : s.method,
          reference: s.method === 'mpesa' ? `DEMO-MP-${ord.id}8X` : `DEMO-REF-${ord.id}`,
          status: 'confirmed',
          recordedByUserId: ownerUserId,
          verifiedAt: new Date(),
          notes: 'Demo payment record',
          isDemo: true,
        });
      } else if (s.payStatus === 'partial') {
        await tx.insert(payments).values({
          businessId,
          orderId: ord.id,
          customerId: insertedCustomers[s.cust]?.id ?? null,
          amountKes: Math.round((s.val + s.chg) * 0.5),
          method: 'mpesa',
          reference: `DEMO-PART-${ord.id}`,
          status: 'confirmed',
          recordedByUserId: ownerUserId,
          verifiedAt: new Date(),
          notes: 'Demo partial deposit',
          isDemo: true,
        });
      }
    }

    await tx.insert(expenses).values([
      {
        businessId,
        category: 'fuel',
        amountKes: 4800,
        expenseDate: dayOffset(-3),
        description: 'Demo: Diesel refill — Westlands TotalEnergies',
        vehicleId: bizVehicles[0]?.id ?? null,
        fuelLitres: 28,
        recordedByUserId: ownerUserId,
        isDemo: true,
      },
      {
        businessId,
        category: 'maintenance',
        amountKes: 6500,
        expenseDate: dayOffset(-2),
        description: 'Demo: Brake pads & oil filter service',
        vehicleId: bizVehicles[2]?.id ?? null,
        recordedByUserId: ownerUserId,
        isDemo: true,
      },
      {
        businessId,
        category: 'driver_payment',
        amountKes: 12000,
        expenseDate: dayOffset(-1),
        description: 'Demo: Weekly driver facilitation allowance',
        driverId: insertedDrivers[0]?.id ?? null,
        recordedByUserId: ownerUserId,
        isDemo: true,
      },
      {
        businessId,
        category: 'parking',
        amountKes: 600,
        expenseDate: dayOffset(0),
        description: 'Demo: Nairobi CBD & Westlands county parking',
        vehicleId: bizVehicles[0]?.id ?? null,
        recordedByUserId: ownerUserId,
        isDemo: true,
      },
    ]);

    if (bizVehicles[2]) {
      await tx.insert(maintenanceRecords).values({
        businessId,
        vehicleId: bizVehicles[2].id,
        serviceType: 'Full Engine & Brake Service',
        serviceDate: dayOffset(-80),
        nextServiceDate: dayOffset(5),
        costKes: 14500,
        vendor: 'Industrial Area Auto Care (Demo)',
        mileageKm: 92850,
        notes: 'Demo maintenance record — next service due soon.',
      });
    }

    await tx.insert(notifications).values([
      {
        businessId,
        userId: ownerUserId,
        category: 'maintenance',
        title: 'Vehicle service due soon',
        message: 'Isuzu D-Max (KCT 903R) is scheduled for service within 5 days.',
        channel: 'in_app',
        deliveryStatus: 'in_app_delivered',
      },
      {
        businessId,
        userId: ownerUserId,
        category: 'failed',
        title: 'Failed delivery reported',
        message: 'Lavington Green Cafe delivery could not be completed (premises closed).',
        channel: 'in_app',
        deliveryStatus: 'in_app_delivered',
      },
    ]);
  });

  await logAudit({
    businessId,
    userId: ownerUserId,
    actorEmail: ownerEmail,
    action: 'DEMO_DATA_LOADED',
    entityType: 'business',
    entityId: businessId,
    details: { note: 'Sample Kenyan demonstration records added' },
  });

  return { alreadyLoaded: false };
}
