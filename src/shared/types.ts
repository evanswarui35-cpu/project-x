export type UserRole = 'owner' | 'manager' | 'driver';

export type OrderStatus =
  | 'pending'
  | 'assigned'
  | 'accepted'
  | 'picked_up'
  | 'in_transit'
  | 'delivered'
  | 'failed'
  | 'cancelled';

export type PaymentMethod = 'mpesa' | 'cash' | 'bank_transfer' | 'unpaid';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';
export type ExpenseCategory =
  | 'fuel'
  | 'maintenance'
  | 'driver_payment'
  | 'parking'
  | 'delivery'
  | 'other';

export const ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'assigned',
  'accepted',
  'picked_up',
  'in_transit',
  'delivered',
  'failed',
  'cancelled',
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  assigned: 'Assigned',
  accepted: 'Accepted',
  picked_up: 'Picked Up',
  in_transit: 'In Transit',
  delivered: 'Delivered',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const ORDER_STATUS_TEXT_COLOR: Record<OrderStatus, string> = {
  pending: 'text-amber-700',
  assigned: 'text-sky-700',
  accepted: 'text-indigo-700',
  picked_up: 'text-blue-700',
  in_transit: 'text-teal-700',
  delivered: 'text-emerald-700',
  failed: 'text-red-700',
  cancelled: 'text-slate-500',
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  fuel: 'Fuel',
  maintenance: 'Vehicle Maintenance',
  driver_payment: 'Driver Payments',
  parking: 'Parking Fees',
  delivery: 'Delivery Costs',
  other: 'Other Operational',
};

export const VEHICLE_TYPE_LABELS: Record<string, string> = {
  motorbike: 'Motorbike',
  van: 'Delivery Van',
  pickup: 'Pickup Truck',
  truck: 'Box Truck',
  tuk_tuk: 'Tuk-Tuk',
};

export const KENYAN_INDUSTRIES = [
  'Water Delivery',
  'Cooking Gas (LPG)',
  'Courier & Parcel',
  'Online Retail',
  'Furniture Delivery',
  'Small Logistics',
  'Local Distributor',
  'Own-Fleet Business',
];

export function formatKes(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `KSh ${safe.toLocaleString('en-KE')}`;
}

export function formatDateShort(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '—';
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeShort(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '—';
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleString('en-KE', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface PlanDto {
  id: number;
  slug: string;
  name: string;
  description: string;
  priceKes: number;
  maxDrivers: number;
  maxMonthlyDeliveries: number;
  features: string[];
  includesFleet: boolean;
  includesExpenses: boolean;
  includesAdvancedReports: boolean;
  isActive: boolean;
  sortOrder: number;
}

export interface SessionContext {
  user: {
    id: number;
    email: string;
    fullName: string;
    phone: string;
    avatarUrl: string;
    isSuperAdmin: boolean;
  };
  memberships: Array<{
    businessId: number;
    businessName: string;
    businessSlug: string;
    industry: string;
    city: string;
    status: string;
    role: UserRole;
  }>;
  activeBusiness: {
    id: number;
    name: string;
    slug: string;
    industry: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    registrationNumber: string;
    currency: string;
    status: string;
    isDemo: boolean;
  } | null;
  activeRole: UserRole | null;
  subscription: {
    id: number;
    status: string;
    currentPeriodStart: string;
    currentPeriodEnd: string;
    autoRenew: boolean;
    plan: PlanDto;
  } | null;
  driverProfileId: number | null;
  integrations: {
    mpesaDarajaConfigured: boolean;
    smsConfigured: boolean;
    emailConfigured: boolean;
    whatsappConfigured: boolean;
  };
}
