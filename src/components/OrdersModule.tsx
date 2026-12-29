import React, { useEffect, useState, useCallback } from 'react';
import { Copy, Plus, Search, X, Check } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatDateShort,
  formatDateTimeShort,
  formatKes,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TEXT_COLOR,
  todayIso,
  type OrderStatus,
  type PaymentMethod,
} from '../shared/types.ts';

interface OrderRow {
  id: number;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryInstructions: string;
  scheduledDate: string;
  estimatedWindow: string;
  deliveryChargeKes: number;
  orderValueKes: number;
  paymentMethod: PaymentMethod;
  paymentStatus: string;
  status: OrderStatus;
  assignedDriverId: number | null;
  assignedVehicleId: number | null;
  driverName: string | null;
  vehicleReg: string | null;
  trackingToken: string;
  failureReason: string;
  hasProofOfDelivery: boolean;
  paidAmountKes: number;
  isDemo: boolean;
}

interface OrderDetailPayload {
  order: OrderRow;
  history: Array<{ id: number; previousStatus: string | null; newStatus: OrderStatus; changedByName: string; note: string; createdAt: string }>;
  proofOfDelivery: {
    recipientName: string;
    signatureDataUrl: string;
    photoDataUrl: string;
    deliveryNotes: string;
    confirmedAt: string;
  } | null;
  payments: Array<{ id: number; amountKes: number; method: string; reference: string; status: string; createdAt: string }>;
}

interface OrdersModuleProps {
  businessId: number;
  openCreateInitially?: boolean;
  onCreateConsumed?: () => void;
}

export const OrdersModule: React.FC<OrdersModuleProps> = ({
  businessId,
  openCreateInitially,
  onCreateConsumed,
}) => {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [drivers, setDrivers] = useState<Array<{ id: number; fullName: string; status: string }>>([]);
  const [vehicles, setVehicles] = useState<Array<{ id: number; registrationNumber: string; vehicleType: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    customerName: '',
    customerPhone: '+254 ',
    deliveryAddress: '',
    deliveryInstructions: '',
    scheduledDate: todayIso(),
    estimatedWindow: '09:00 – 12:00',
    deliveryChargeKes: '300',
    orderValueKes: '2500',
    paymentMethod: 'mpesa' as PaymentMethod,
    assignedDriverId: '',
    assignedVehicleId: '',
  });

  const [detail, setDetail] = useState<OrderDetailPayload | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const headers = { 'x-business-id': String(businessId) };
      const [ordRes, drvRes, vehRes] = await Promise.all([
        authFetch(`/api/biz/orders?${params.toString()}`, { headers }),
        authFetch('/api/biz/drivers', { headers }),
        authFetch('/api/biz/vehicles', { headers }),
      ]);
      const ordJson = await ordRes.json();
      if (!ordRes.ok) throw new Error(ordJson.error || 'Failed to load orders.');
      setOrders(ordJson.orders || []);

      if (drvRes.ok) {
        const dJson = await drvRes.json();
        setDrivers((dJson.drivers || []).filter((d: { status: string }) => d.status === 'active'));
      }
      if (vehRes.ok) {
        const vJson = await vehRes.json();
        setVehicles(vJson.vehicles || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch orders.');
    } finally {
      setLoading(false);
    }
  }, [businessId, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (openCreateInitially) {
      setShowCreate(true);
      onCreateConsumed?.();
    }
  }, [openCreateInitially, onCreateConsumed]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/biz/orders', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({
          customerName: form.customerName,
          customerPhone: form.customerPhone,
          deliveryAddress: form.deliveryAddress,
          deliveryInstructions: form.deliveryInstructions,
          scheduledDate: form.scheduledDate,
          estimatedWindow: form.estimatedWindow,
          deliveryChargeKes: Number(form.deliveryChargeKes) || 0,
          orderValueKes: Number(form.orderValueKes) || 0,
          paymentMethod: form.paymentMethod,
          assignedDriverId: form.assignedDriverId ? Number(form.assignedDriverId) : null,
          assignedVehicleId: form.assignedVehicleId ? Number(form.assignedVehicleId) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not create order.');
      setShowCreate(false);
      setForm({
        customerName: '',
        customerPhone: '+254 ',
        deliveryAddress: '',
        deliveryInstructions: '',
        scheduledDate: todayIso(),
        estimatedWindow: '09:00 – 12:00',
        deliveryChargeKes: '300',
        orderValueKes: '2500',
        paymentMethod: 'mpesa',
        assignedDriverId: '',
        assignedVehicleId: '',
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save order.');
    } finally {
      setSaving(false);
    }
  };

  const openDetail = async (orderId: number) => {
    const res = await authFetch(`/api/biz/orders/${orderId}`, {
      headers: { 'x-business-id': String(businessId) },
    });
    if (res.ok) {
      const json = await res.json();
      setDetail(json);
    }
  };

  const handleStatusChange = async (orderId: number, status: OrderStatus) => {
    setUpdatingStatus(true);
    try {
      const res = await authFetch(`/api/biz/orders/${orderId}/status`, {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({
          status,
          note: statusNote || `Updated to ${ORDER_STATUS_LABELS[status]}`,
          failureReason: status === 'failed' ? statusNote : undefined,
        }),
      });
      if (res.ok) {
        setStatusNote('');
        await openDetail(orderId);
        await loadData();
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleReassign = async (orderId: number, driverId: string, vehicleId: string) => {
    const res = await authFetch(`/api/biz/orders/${orderId}`, {
      method: 'PATCH',
      headers: { 'x-business-id': String(businessId) },
      body: JSON.stringify({
        assignedDriverId: driverId ? Number(driverId) : null,
        assignedVehicleId: vehicleId ? Number(vehicleId) : null,
      }),
    });
    if (res.ok) {
      await openDetail(orderId);
      await loadData();
    }
  };

  const copyTrackingLink = async (order: OrderRow) => {
    const url = `${window.location.origin}/#/track/${order.trackingToken}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(order.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Order management</h1>
          <p className="text-sm text-slate-600">Create orders, assign drivers &amp; vehicles, and track full status history.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New order
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {/* Search & Filter Segmented Bar */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, customer, phone..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(['all', ...ORDER_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-[#0B1528] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B1528]'
              }`}
            >
              {st === 'all' ? 'All' : ORDER_STATUS_LABELS[st]}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading orders...</div>
        ) : orders.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600">
            No matching delivery orders found. Create an order to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Order</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Destination</th>
                  <th className="py-2.5 px-4 font-medium">Driver / Vehicle</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Payment</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total (KES)</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openDetail(o.id)}
                        className="font-mono text-xs font-semibold text-teal-700 hover:underline cursor-pointer tabular-nums"
                      >
                        {o.orderNumber}
                      </button>
                      <p className="text-xs text-slate-500">{formatDateShort(o.scheduledDate)}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#0B1528]">{o.customerName}</p>
                      <p className="text-xs text-slate-500 font-mono">{o.customerPhone}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-[200px] truncate">{o.deliveryAddress}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      <p className="font-medium text-slate-800">{o.driverName || 'Unassigned'}</p>
                      {o.vehicleReg && <p className="font-mono text-slate-500">{o.vehicleReg}</p>}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`text-xs font-semibold ${ORDER_STATUS_TEXT_COLOR[o.status]}`}>
                        {ORDER_STATUS_LABELS[o.status]}
                      </span>
                      {o.hasProofOfDelivery && (
                        <p className="text-[11px] text-emerald-700">PoD saved</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap capitalize text-slate-700">
                      {o.paymentStatus}
                      <span className="text-slate-400"> · {o.paymentMethod.replace('_', ' ')}</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-right font-medium text-[#0B1528] tabular-nums whitespace-nowrap">
                      {formatKes(o.orderValueKes + o.deliveryChargeKes)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => copyTrackingLink(o)}
                        title="Copy customer tracking link"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer mr-1.5"
                      >
                        {copiedId === o.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === o.id ? 'Copied' : 'Track'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openDetail(o.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#0B1528] border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Order Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1528]">Create delivery order</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-500 hover:text-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Customer name</label>
                  <input
                    required
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="Kilimani Fresh Mart"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Customer phone</label>
                  <input
                    required
                    value={form.customerPhone}
                    onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="+254 712 345 678"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Delivery address</label>
                <input
                  required
                  value={form.deliveryAddress}
                  onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  placeholder="Argwings Kodhek Rd, Kilimani, Nairobi"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Delivery instructions</label>
                <textarea
                  rows={2}
                  value={form.deliveryInstructions}
                  onChange={(e) => setForm({ ...form, deliveryInstructions: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  placeholder="Gate code, contact person, or item count"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Scheduled date</label>
                  <input
                    type="date"
                    required
                    value={form.scheduledDate}
                    onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Estimated window</label>
                  <input
                    value={form.estimatedWindow}
                    onChange={(e) => setForm({ ...form, estimatedWindow: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="09:00 – 12:00"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Order value (KES)</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.orderValueKes}
                    onChange={(e) => setForm({ ...form, orderValueKes: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Delivery charge (KES)</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.deliveryChargeKes}
                    onChange={(e) => setForm({ ...form, deliveryChargeKes: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment method</label>
                  <select
                    value={form.paymentMethod}
                    onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="mpesa">M-Pesa</option>
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank transfer</option>
                    <option value="unpaid">Unpaid / Invoice</option>
                  </select>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assign driver (optional)</label>
                  <select
                    value={form.assignedDriverId}
                    onChange={(e) => setForm({ ...form, assignedDriverId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Leave unassigned</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>{d.fullName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assign vehicle (optional)</label>
                  <select
                    value={form.assignedVehicleId}
                    onChange={(e) => setForm({ ...form, assignedVehicleId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">No vehicle selected</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>{v.registrationNumber} ({v.vehicleType})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="pt-3 flex justify-end gap-2.5 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Creating...' : 'Create order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Order Detail Drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex justify-end">
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto border-l border-slate-200 p-6 space-y-6">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-lg font-bold text-[#0B1528] tabular-nums">{detail.order.orderNumber}</p>
                <p className={`text-xs font-semibold mt-0.5 ${ORDER_STATUS_TEXT_COLOR[detail.order.status]}`}>
                  {ORDER_STATUS_LABELS[detail.order.status]}
                </p>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="text-slate-500 hover:text-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm border-y border-slate-200 py-4">
              <div>
                <p className="text-xs text-slate-500">Customer</p>
                <p className="font-medium text-[#0B1528]">{detail.order.customerName}</p>
                <p className="text-xs font-mono text-slate-600">{detail.order.customerPhone}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Value + Charge</p>
                <p className="font-mono font-semibold text-[#0B1528] tabular-nums">
                  {formatKes(detail.order.orderValueKes + detail.order.deliveryChargeKes)}
                </p>
                <p className="text-xs text-slate-500 capitalize">{detail.order.paymentStatus} payment</p>
              </div>
              <div className="col-span-2">
                <p className="text-xs text-slate-500">Address &amp; Instructions</p>
                <p className="text-slate-800">{detail.order.deliveryAddress}</p>
                {detail.order.deliveryInstructions && (
                  <p className="text-xs text-slate-500 mt-1">{detail.order.deliveryInstructions}</p>
                )}
              </div>
            </div>

            {/* Assignment */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Driver &amp; vehicle assignment</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <select
                  value={detail.order.assignedDriverId ?? ''}
                  onChange={(e) =>
                    handleReassign(
                      detail.order.id,
                      e.target.value,
                      detail.order.assignedVehicleId ? String(detail.order.assignedVehicleId) : '',
                    )
                  }
                  className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Unassigned driver</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>{d.fullName}</option>
                  ))}
                </select>
                <select
                  value={detail.order.assignedVehicleId ?? ''}
                  onChange={(e) =>
                    handleReassign(
                      detail.order.id,
                      detail.order.assignedDriverId ? String(detail.order.assignedDriverId) : '',
                      e.target.value,
                    )
                  }
                  className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Unassigned vehicle</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>{v.registrationNumber}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick Status Update */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Update order status</p>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Optional note or failure reason..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
              <div className="flex flex-wrap gap-1.5">
                {ORDER_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={updatingStatus || detail.order.status === st}
                    onClick={() => handleStatusChange(detail.order.id, st)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded border cursor-pointer disabled:opacity-40 ${
                      detail.order.status === st
                        ? 'bg-[#0B1528] text-white border-[#0B1528]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {ORDER_STATUS_LABELS[st]}
                  </button>
                ))}
              </div>
            </div>

            {/* Proof of Delivery */}
            {detail.proofOfDelivery && (
              <div className="border-t border-slate-200 pt-4 space-y-2">
                <p className="text-xs font-semibold text-slate-700">Proof of delivery</p>
                <p className="text-sm text-slate-800">
                  Received by <strong>{detail.proofOfDelivery.recipientName}</strong> ·{' '}
                  {formatDateTimeShort(detail.proofOfDelivery.confirmedAt)}
                </p>
                {detail.proofOfDelivery.deliveryNotes && (
                  <p className="text-xs text-slate-600">{detail.proofOfDelivery.deliveryNotes}</p>
                )}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  {detail.proofOfDelivery.signatureDataUrl && (
                    <img
                      src={detail.proofOfDelivery.signatureDataUrl}
                      alt="Recipient signature"
                      className="border border-slate-200 rounded-lg bg-white h-24 w-full object-contain"
                    />
                  )}
                  {detail.proofOfDelivery.photoDataUrl && (
                    <img
                      src={detail.proofOfDelivery.photoDataUrl}
                      alt="Delivery proof photograph"
                      className="border border-slate-200 rounded-lg h-24 w-full object-cover"
                    />
                  )}
                </div>
              </div>
            )}

            {/* History */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <p className="text-xs font-semibold text-slate-700">Status history</p>
              {detail.history.map((h) => (
                <div key={h.id} className="text-xs border-b border-slate-100 pb-2">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#0B1528]">{ORDER_STATUS_LABELS[h.newStatus]}</span>
                    <span className="text-slate-500">{formatDateTimeShort(h.createdAt)}</span>
                  </div>
                  <p className="text-slate-600 mt-0.5">{h.note || 'Status updated'} · {h.changedByName}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
