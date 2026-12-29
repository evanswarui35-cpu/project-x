import React, { useEffect, useState, useCallback } from 'react';
import { Plus, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTimeShort, formatKes } from '../shared/types.ts';

interface PaymentRow {
  id: number;
  orderId: number;
  orderNumber: string;
  customerName: string;
  amountKes: number;
  method: string;
  reference: string;
  status: string;
  notes: string;
  createdAt: string;
}

export const PaymentsModule: React.FC<{ businessId: number; isOwner: boolean }> = ({
  businessId,
  isOwner,
}) => {
  const [summary, setSummary] = useState({ confirmedTotal: 0, pendingTotal: 0, outstandingTotal: 0 });
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [orders, setOrders] = useState<Array<{ id: number; orderNumber: string; customerName: string; orderValueKes: number; deliveryChargeKes: number }>>([]);
  const [darajaConfigured, setDarajaConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    orderId: '',
    amountKes: '',
    method: 'mpesa',
    reference: '',
    status: 'pending_verification',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = { 'x-business-id': String(businessId) };
      const [payRes, ordRes] = await Promise.all([
        authFetch('/api/biz/payments', { headers }),
        authFetch('/api/biz/orders', { headers }),
      ]);
      const pJson = await payRes.json();
      if (!payRes.ok) throw new Error(pJson.error || 'Failed to load payments.');
      setSummary(pJson.summary);
      setPayments(pJson.payments || []);
      setDarajaConfigured(Boolean(pJson.mpesaDarajaConfigured));
      if (ordRes.ok) {
        const oJson = await ordRes.json();
        setOrders(oJson.orders || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payments.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/biz/payments', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({
          orderId: Number(form.orderId),
          amountKes: Number(form.amountKes),
          method: form.method,
          reference: form.reference,
          status: form.method === 'mpesa' ? 'pending_verification' : form.status,
          notes: form.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not record payment.');
      setShowAdd(false);
      setForm({ orderId: '', amountKes: '', method: 'mpesa', reference: '', status: 'pending_verification', notes: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async (paymentId: number, status: 'confirmed' | 'failed') => {
    setError('');
    const res = await authFetch(`/api/biz/payments/${paymentId}/verify`, {
      method: 'PATCH',
      headers: { 'x-business-id': String(businessId) },
      body: JSON.stringify({ status }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Could not update payment status.');
      return;
    }
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Payment management</h1>
          <p className="text-sm text-slate-600">
            Reconcile M-Pesa, cash, and bank transfers against orders. Never stores customer M-Pesa PINs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (orders[0] && !form.orderId) {
              setForm((f) => ({
                ...f,
                orderId: String(orders[0].id),
                amountKes: String(orders[0].orderValueKes + orders[0].deliveryChargeKes),
              }));
            }
            setShowAdd(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Record payment
        </button>
      </div>

      {!darajaConfigured && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-900">
          <strong>M-Pesa Daraja API not yet configured:</strong> New M-Pesa references are saved as{' '}
          <em>pending verification</em> until confirmed by your business owner or validated by a live Daraja callback.
        </div>
      )}

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>}

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Confirmed revenue</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1">{formatKes(summary.confirmedTotal)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Pending verification</p>
          <p className="font-mono text-2xl font-semibold text-amber-700 tabular-nums mt-1">{formatKes(summary.pendingTotal)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Outstanding order balance</p>
          <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums mt-1">{formatKes(summary.outstandingTotal)}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading payment ledger...</div>
        ) : payments.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600">No payments recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Order</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Method</th>
                  <th className="py-2.5 px-4 font-medium">Reference</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  {isOwner && <th className="py-2.5 px-4 font-medium text-right">Verify</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0B1528]">{p.orderNumber}</td>
                    <td className="py-3 px-4 text-slate-700">{p.customerName}</td>
                    <td className="py-3 px-4 text-xs uppercase font-medium text-slate-700">{p.method.replace('_', ' ')}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{p.reference || '—'}</td>
                    <td className={`py-3 px-4 text-xs font-semibold capitalize ${
                      p.status === 'confirmed'
                        ? 'text-emerald-700'
                        : p.status === 'failed'
                          ? 'text-red-700'
                          : 'text-amber-700'
                    }`}>
                      {p.status.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">{formatDateTimeShort(p.createdAt)}</td>
                    <td className="py-3 px-4 font-mono text-right font-semibold text-[#0B1528] tabular-nums">{formatKes(p.amountKes)}</td>
                    {isOwner && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {p.status === 'pending_verification' && (
                          <div className="inline-flex gap-1.5">
                            <button type="button" onClick={() => handleVerify(p.id, 'confirmed')} className="px-2 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 rounded hover:bg-emerald-50 cursor-pointer">
                              Confirm
                            </button>
                            <button type="button" onClick={() => handleVerify(p.id, 'failed')} className="px-2 py-1 text-xs font-medium text-red-700 border border-red-200 rounded hover:bg-red-50 cursor-pointer">
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1528]">Record customer payment</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-slate-500 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleRecord} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Order</label>
                <select required value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                  <option value="">Select order...</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.customerName} ({formatKes(o.orderValueKes + o.deliveryChargeKes)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount (KES)</label>
                  <input type="number" min="1" required value={form.amountKes} onChange={(e) => setForm({ ...form, amountKes: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Method</label>
                  <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    <option value="mpesa">M-Pesa</option>
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank transfer</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Transaction reference</label>
                <input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="e.g. SLK48H2Q9P" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono uppercase" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer">{saving ? 'Saving...' : 'Save payment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
