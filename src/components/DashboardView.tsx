import React, { useEffect, useState, useCallback } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Plus, Trash2, Database } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  EXPENSE_CATEGORY_LABELS,
  formatDateShort,
  formatKes,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TEXT_COLOR,
  type ExpenseCategory,
  type OrderStatus,
} from '../shared/types.ts';

interface DashboardResponse {
  kpis: {
    totalDeliveriesToday: number;
    totalOrders: number;
    pendingDeliveries: number;
    inProgressDeliveries: number;
    deliveredCount: number;
    failedCount: number;
    successRate: number;
    totalRevenue: number;
    outstandingPayments: number;
    activeDrivers: number;
    totalVehicles: number;
    vehiclesInMaintenance: number;
    monthlyExpenses: number;
  };
  charts: {
    daily: Array<{ date: string; label: string; delivered: number; failed: number; pending: number; revenue: number }>;
    weekly: Array<{ week: string; total: number; delivered: number }>;
    monthly: Array<{ month: string; revenue: number; expenses: number }>;
    expensesByCategory: Array<{ category: string; amount: number }>;
    statusBreakdown: Array<{ name: string; value: number }>;
  };
  recentOrders: Array<{
    id: number;
    orderNumber: string;
    customerName: string;
    scheduledDate: string;
    status: OrderStatus;
    orderValueKes: number;
    deliveryChargeKes: number;
    isDemo: boolean;
  }>;
  hasDemoData: boolean;
}

const PIE_COLORS = ['#059669', '#0D9488', '#D97706', '#DC2626'];

interface DashboardViewProps {
  onNavigate: (tab: string) => void;
  onCreateOrder: () => void;
  isOwner: boolean;
  businessId: number;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onCreateOrder,
  isOwner,
  businessId,
}) => {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyDemo, setBusyDemo] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/biz/dashboard', {
        headers: { 'x-business-id': String(businessId) },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load dashboard.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleLoadDemo = async () => {
    setBusyDemo(true);
    try {
      await authFetch('/api/biz/demo-data', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
      });
      await load();
    } finally {
      setBusyDemo(false);
    }
  };

  const handleClearDemo = async () => {
    setBusyDemo(true);
    try {
      await authFetch('/api/biz/demo-data', {
        method: 'DELETE',
        headers: { 'x-business-id': String(businessId) },
      });
      await load();
    } finally {
      setBusyDemo(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-6 text-sm">
        {error || 'Dashboard data could not be retrieved.'}
      </div>
    );
  }

  const { kpis, charts, recentOrders, hasDemoData } = data;
  const kpiCards = [
    { label: 'Deliveries today', value: String(kpis.totalDeliveriesToday), sub: `${kpis.totalOrders} total orders` },
    { label: 'Pending', value: String(kpis.pendingDeliveries), sub: 'Awaiting assignment' },
    { label: 'In progress', value: String(kpis.inProgressDeliveries), sub: 'Assigned to in transit' },
    { label: 'Delivered', value: String(kpis.deliveredCount), sub: `${kpis.successRate}% success rate` },
    { label: 'Failed', value: String(kpis.failedCount), sub: 'Require follow-up' },
    { label: 'Total revenue', value: formatKes(kpis.totalRevenue), sub: 'Confirmed payments' },
    { label: 'Outstanding', value: formatKes(kpis.outstandingPayments), sub: 'Unpaid order balance' },
    { label: 'Active drivers', value: String(kpis.activeDrivers), sub: 'Available on roster' },
    { label: 'Total vehicles', value: String(kpis.totalVehicles), sub: `${kpis.vehiclesInMaintenance} in service` },
    { label: 'Monthly expenses', value: formatKes(kpis.monthlyExpenses), sub: 'Current calendar month' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Operations overview</h1>
          <p className="text-sm text-slate-600">Live figures calculated from your business database.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isOwner && !hasDemoData && kpis.totalOrders === 0 && (
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={busyDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1528] bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5" />
              {busyDemo ? 'Loading...' : 'Load sample data'}
            </button>
          )}
          {isOwner && hasDemoData && (
            <button
              type="button"
              onClick={handleClearDemo}
              disabled={busyDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 cursor-pointer disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear demo data
            </button>
          )}
          <button
            type="button"
            onClick={onCreateOrder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New order
          </button>
        </div>
      </div>

      {/* 10 KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        {kpiCards.map((c) => (
          <div key={c.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">{c.label}</p>
            <p className="font-mono text-xl font-semibold text-[#0B1528] tabular-nums mt-1.5 truncate">
              {c.value}
            </p>
            <p className="text-xs text-slate-500 mt-1 truncate">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts Row 1 */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="font-display text-base font-bold text-[#0B1528]">Daily delivery performance (7 days)</h2>
            <span className="text-xs text-slate-500">Delivered · Pending · Failed</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.daily}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="delivered" name="Delivered" stackId="a" fill="#059669" radius={[0, 0, 0, 0]} />
                <Bar dataKey="pending" name="Pending/Active" stackId="a" fill="#0D9488" />
                <Bar dataKey="failed" name="Failed" stackId="a" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="font-display text-base font-bold text-[#0B1528]">Delivery success breakdown</h2>
            <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums">
              {kpis.successRate}% rate
            </span>
          </div>
          {kpis.totalOrders === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              Create orders to view status distribution.
            </div>
          ) : (
            <div className="h-64 w-full flex flex-col sm:flex-row items-center">
              <div className="w-full sm:w-1/2 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={charts.statusBreakdown.filter((s) => s.value > 0)}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={45}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {charts.statusBreakdown
                        .filter((s) => s.value > 0)
                        .map((entry, idx) => (
                          <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full sm:w-1/2 space-y-2.5 text-sm pl-2">
                {charts.statusBreakdown.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-slate-700">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      {item.name}
                    </span>
                    <span className="font-mono font-semibold text-[#0B1528] tabular-nums">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#0B1528] mb-4">
            Monthly revenue vs expenses (KES)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.monthly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatKes(Number(val ?? 0))} />
                <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#0D9488" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="expenses" name="Expenses" stroke="#DC2626" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#0B1528] mb-4">Weekly trend</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.weekly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="total" name="Total" fill="#0B1528" radius={[4, 4, 0, 0]} />
                <Bar dataKey="delivered" name="Delivered" fill="#14B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#0B1528] mb-4">Expense mix</h2>
          {charts.expensesByCategory.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 text-center">
              No operational expenses recorded yet.
            </div>
          ) : (
            <div className="space-y-3 mt-2">
              {charts.expensesByCategory.map((e) => {
                const max = Math.max(...charts.expensesByCategory.map((x) => x.amount), 1);
                const pct = Math.round((e.amount / max) * 100);
                return (
                  <div key={e.category}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-700 font-medium">
                        {EXPENSE_CATEGORY_LABELS[e.category as ExpenseCategory] || e.category}
                      </span>
                      <span className="font-mono text-[#0B1528] tabular-nums">{formatKes(e.amount)}</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-teal-600 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[#0B1528]">Recent delivery orders</h2>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
          >
            View all orders
          </button>
        </div>
        {recentOrders.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600 mb-3">No delivery orders recorded yet.</p>
            <button
              type="button"
              onClick={onCreateOrder}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer"
            >
              Create first order
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-5 font-medium">Order</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-5 font-medium text-right">Total (KES)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="py-3 px-5 font-mono text-xs font-semibold text-[#0B1528] tabular-nums">
                      {o.orderNumber}
                      {o.isDemo && <span className="ml-2 font-sans font-normal text-slate-400">Demo</span>}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{o.customerName}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{formatDateShort(o.scheduledDate)}</td>
                    <td className={`py-3 px-4 font-medium whitespace-nowrap ${ORDER_STATUS_TEXT_COLOR[o.status]}`}>
                      {ORDER_STATUS_LABELS[o.status]}
                    </td>
                    <td className="py-3 px-5 font-mono text-right text-[#0B1528] tabular-nums whitespace-nowrap">
                      {formatKes(o.orderValueKes + o.deliveryChargeKes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
