import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const subscriptionPlans = pgTable('subscription_plans', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  priceKes: integer('price_kes').notNull(),
  maxDrivers: integer('max_drivers').notNull(),
  maxMonthlyDeliveries: integer('max_monthly_deliveries').notNull(),
  featuresJson: text('features_json').notNull(),
  includesFleet: boolean('includes_fleet').notNull().default(false),
  includesExpenses: boolean('includes_expenses').notNull().default(false),
  includesAdvancedReports: boolean('includes_advanced_reports').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    avatarUrl: text('avatar_url').notNull().default(''),
    isSuperAdmin: boolean('is_super_admin').notNull().default(false),
    isSuspended: boolean('is_suspended').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_email_idx').on(table.email)],
);

export const businesses = pgTable(
  'businesses',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    industry: text('industry').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull(),
    address: text('address').notNull(),
    city: text('city').notNull().default('Nairobi'),
    registrationNumber: text('registration_number').notNull().default(''),
    currency: text('currency').notNull().default('KES'),
    status: text('status').notNull().default('active'), // active | suspended
    ownerUserId: integer('owner_user_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('businesses_owner_idx').on(table.ownerUserId)],
);

export const businessMemberships = pgTable(
  'business_memberships',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(), // owner | manager | driver
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('business_memberships_biz_user_uidx').on(table.businessId, table.userId),
    index('business_memberships_user_idx').on(table.userId),
  ],
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    planId: integer('plan_id')
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' })
      .notNull(),
    status: text('status').notNull().default('active'), // active | expired | pending | cancelled
    currentPeriodStart: timestamp('current_period_start').defaultNow().notNull(),
    currentPeriodEnd: timestamp('current_period_end').notNull(),
    autoRenew: boolean('auto_renew').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('subscriptions_status_idx').on(table.status)],
);

export const subscriptionPayments = pgTable(
  'subscription_payments',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    subscriptionId: integer('subscription_id')
      .references(() => subscriptions.id, { onDelete: 'cascade' })
      .notNull(),
    planId: integer('plan_id')
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' })
      .notNull(),
    amountKes: integer('amount_kes').notNull(),
    method: text('method').notNull(), // mpesa | bank_transfer | cash
    reference: text('reference').notNull(),
    status: text('status').notNull().default('pending_verification'), // pending_verification | confirmed | failed
    notes: text('notes').notNull().default(''),
    confirmedAt: timestamp('confirmed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('sub_payments_biz_idx').on(table.businessId)],
);

export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull().default(''),
    address: text('address').notNull(),
    notes: text('notes').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('customers_biz_idx').on(table.businessId),
    index('customers_phone_idx').on(table.businessId, table.phone),
  ],
);

export const vehicles = pgTable(
  'vehicles',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    registrationNumber: text('registration_number').notNull(),
    vehicleType: text('vehicle_type').notNull(), // motorbike | van | pickup | truck | tuk_tuk
    makeModel: text('make_model').notNull().default(''),
    status: text('status').notNull().default('available'), // available | in_use | maintenance | retired
    lastServiceDate: text('last_service_date').notNull().default(''),
    nextServiceDate: text('next_service_date').notNull().default(''),
    mileageKm: integer('mileage_km').notNull().default(0),
    notes: text('notes').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('vehicles_biz_idx').on(table.businessId),
    uniqueIndex('vehicles_biz_reg_uidx').on(table.businessId, table.registrationNumber),
  ],
);

export const drivers = pgTable(
  'drivers',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull().default(''),
    licenseNumber: text('license_number').notNull(),
    licenseExpiry: text('license_expiry').notNull().default(''),
    assignedVehicleId: integer('assigned_vehicle_id').references(() => vehicles.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('active'), // active | inactive
    lastLatitude: doublePrecision('last_latitude'),
    lastLongitude: doublePrecision('last_longitude'),
    lastLocationAccuracy: doublePrecision('last_location_accuracy'),
    lastLocationUpdatedAt: timestamp('last_location_updated_at'),
    locationConsentGranted: boolean('location_consent_granted').notNull().default(false),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('drivers_biz_idx').on(table.businessId),
    index('drivers_user_idx').on(table.userId),
    index('drivers_email_idx').on(table.businessId, table.email),
  ],
);

export const deliveryOrders = pgTable(
  'delivery_orders',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    orderNumber: text('order_number').notNull().unique(),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    deliveryInstructions: text('delivery_instructions').notNull().default(''),
    scheduledDate: text('scheduled_date').notNull(), // YYYY-MM-DD
    estimatedWindow: text('estimated_window').notNull().default(''),
    deliveryChargeKes: integer('delivery_charge_kes').notNull().default(0),
    orderValueKes: integer('order_value_kes').notNull().default(0),
    paymentMethod: text('payment_method').notNull().default('unpaid'), // mpesa | cash | bank_transfer | unpaid
    paymentStatus: text('payment_status').notNull().default('unpaid'), // unpaid | partial | paid
    status: text('status').notNull().default('pending'), // pending | assigned | accepted | picked_up | in_transit | delivered | failed | cancelled
    assignedDriverId: integer('assigned_driver_id').references(() => drivers.id, {
      onDelete: 'set null',
    }),
    assignedVehicleId: integer('assigned_vehicle_id').references(() => vehicles.id, {
      onDelete: 'set null',
    }),
    trackingToken: text('tracking_token').notNull().unique(),
    failureReason: text('failure_reason').notNull().default(''),
    destinationLat: doublePrecision('destination_lat'),
    destinationLng: doublePrecision('destination_lng'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('orders_biz_idx').on(table.businessId),
    index('orders_biz_status_idx').on(table.businessId, table.status),
    index('orders_biz_date_idx').on(table.businessId, table.scheduledDate),
    index('orders_driver_idx').on(table.assignedDriverId),
  ],
);

export const orderStatusHistory = pgTable(
  'order_status_history',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    orderId: integer('order_id')
      .references(() => deliveryOrders.id, { onDelete: 'cascade' })
      .notNull(),
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    changedByUserId: integer('changed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    changedByName: text('changed_by_name').notNull().default('System'),
    note: text('note').notNull().default(''),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('order_history_order_idx').on(table.orderId)],
);

export const proofOfDelivery = pgTable(
  'proof_of_delivery',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    orderId: integer('order_id')
      .references(() => deliveryOrders.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    driverId: integer('driver_id').references(() => drivers.id, { onDelete: 'set null' }),
    recipientName: text('recipient_name').notNull(),
    signatureDataUrl: text('signature_data_url').notNull().default(''),
    photoDataUrl: text('photo_data_url').notNull().default(''),
    deliveryNotes: text('delivery_notes').notNull().default(''),
    acknowledged: boolean('acknowledged').notNull().default(true),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    confirmedAt: timestamp('confirmed_at').defaultNow().notNull(),
  },
  (table) => [index('pod_biz_idx').on(table.businessId)],
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    orderId: integer('order_id')
      .references(() => deliveryOrders.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    amountKes: integer('amount_kes').notNull(),
    method: text('method').notNull(), // mpesa | cash | bank_transfer
    reference: text('reference').notNull().default(''),
    status: text('status').notNull().default('confirmed'), // pending_verification | confirmed | failed
    recordedByUserId: integer('recorded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    verifiedAt: timestamp('verified_at'),
    notes: text('notes').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('payments_biz_idx').on(table.businessId),
    index('payments_order_idx').on(table.orderId),
  ],
);

export const expenses = pgTable(
  'expenses',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull(), // fuel | maintenance | driver_payment | parking | delivery | other
    amountKes: integer('amount_kes').notNull(),
    expenseDate: text('expense_date').notNull(), // YYYY-MM-DD
    description: text('description').notNull(),
    vehicleId: integer('vehicle_id').references(() => vehicles.id, { onDelete: 'set null' }),
    driverId: integer('driver_id').references(() => drivers.id, { onDelete: 'set null' }),
    fuelLitres: doublePrecision('fuel_litres'),
    receiptDataUrl: text('receipt_data_url').notNull().default(''),
    recordedByUserId: integer('recorded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('expenses_biz_idx').on(table.businessId),
    index('expenses_biz_date_idx').on(table.businessId, table.expenseDate),
  ],
);

export const maintenanceRecords = pgTable(
  'maintenance_records',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    vehicleId: integer('vehicle_id')
      .references(() => vehicles.id, { onDelete: 'cascade' })
      .notNull(),
    serviceType: text('service_type').notNull(),
    serviceDate: text('service_date').notNull(),
    nextServiceDate: text('next_service_date').notNull().default(''),
    costKes: integer('cost_kes').notNull().default(0),
    vendor: text('vendor').notNull().default(''),
    mileageKm: integer('mileage_km').notNull().default(0),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('maintenance_biz_idx').on(table.businessId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    category: text('category').notNull(), // assignment | accepted | completed | failed | payment | delayed | maintenance | system
    title: text('title').notNull(),
    message: text('message').notNull(),
    channel: text('channel').notNull().default('in_app'), // in_app | sms | email | whatsapp
    deliveryStatus: text('delivery_status').notNull().default('in_app_delivered'), // in_app_delivered | queued_provider_not_configured | sent | failed
    isRead: boolean('is_read').notNull().default(false),
    relatedOrderId: integer('related_order_id').references(() => deliveryOrders.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_biz_idx').on(table.businessId)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id').references(() => businesses.id, { onDelete: 'set null' }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email').notNull().default(''),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull().default(''),
    detailsJson: text('details_json').notNull().default('{}'),
    ipAddress: text('ip_address').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_biz_idx').on(table.businessId),
    index('audit_logs_created_idx').on(table.createdAt),
  ],
);

export const contactInquiries = pgTable('contact_inquiries', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  businessName: text('business_name').notNull().default(''),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
