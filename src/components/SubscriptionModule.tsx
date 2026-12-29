import React, { useEffect, useState, useCallback } from 'react';
import { Check } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateShort, formatKes, type PlanDto } from '../shared/types.ts';

interface SubPayload {
  subscription: {
    id: number;
    status: string;
    currentPeriodEnd: string;
    plan: PlanDto;
  } | null;
  usage: { activeDrivers: number; monthlyOrders: number };
  plans: PlanDto[];
  paymentHistory: Array<{
    id: number;
    planName: string;
    amountKes: number;
    method: string;
    reference: string;
    status: string;
    createdAt: string;
  }>;
}

export const SubscriptionModule: React.FC<{ businessId: number; isOwner: boolean; onChanged: () => void }> = ({
  businessId,
  isOwner,
  onChanged,
}) => {
  const [data, setData] = useState<SubPayload | null>(null);
  const [reference, setReference] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [changing, setChanging] = useState('');

  const load = useCallback(async () => {
    const res = await authFetch('/api/biz/subscription', {
      headers: { 'x-business-id': String(businessId) },
    });
    if (res.ok) setData(await res.json());
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleChangePlan = async (slug: string) => {
    setChanging(slug);
    setMsg('');
    setError('');
    try {
      const res = await authFetch('/api/biz/subscription/change', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({
          planSlug: slug,
          method: 'mpesa',
          reference: reference.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not change plan.');
      setReference('');
      setMsg(`Switched plan to ${json.subscription.plan.name}. ${json.paymentRecord ? 'Payment reference submitted for verification.' : ''}`);
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update subscription.');
    } finally {
      setChanging('');
    }
  };

  if (!data) {
    return <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">Loading subscription...</div>;
  }

  const cur = data.subscription;
  const driverPct = cur ? Math.min(100, Math.round((data.usage.activeDrivers / cur.plan.maxDrivers) * 100)) : 0;
  const orderPct = cur ? Math.min(100, Math.round((data.usage.monthlyOrders / cur.plan.maxMonthlyDeliveries) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1528]">Subscription &amp; billing</h1>
        <p className="text-sm text-slate-600">Manage your monthly DispatchPro KES plan and monitor usage limits.</p>
      </div>

      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-lg px-4 py-3">{msg}</div>}
      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>}

      {cur && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 grid md:grid-cols-3 gap-6">
          <div>
            <p className="text-xs text-slate-500">Current plan</p>
            <p className="font-display text-2xl font-bold text-[#0B1528] mt-1">{cur.plan.name}</p>
            <p className="text-xs text-slate-600 mt-1 capitalize">
              {cur.status} · Renews {formatDateShort(cur.currentPeriodEnd)}
            </p>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-600">Active drivers</span>
              <span className="font-mono font-semibold text-[#0B1528] tabular-nums">{data.usage.activeDrivers} / {cur.plan.maxDrivers}</span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-teal-600" style={{ width: `${driverPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-600">Monthly deliveries</span>
              <span className="font-mono font-semibold text-[#0B1528] tabular-nums">{data.usage.monthlyOrders} / {cur.plan.maxMonthlyDeliveries.toLocaleString('en-KE')}</span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-teal-600" style={{ width: `${orderPct}%` }} />
            </div>
          </div>
        </div>
      )}

      {isOwner && (
        <div className="max-w-sm">
          <label className="block text-xs font-medium text-slate-700 mb-1">Optional M-Pesa billing reference when switching</label>
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="e.g. SLK48H2Q9P"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono uppercase"
          />
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-5">
        {data.plans.map((p) => {
          const isCurrent = cur?.plan.slug === p.slug;
          return (
            <div key={p.slug} className={`rounded-xl border p-6 flex flex-col justify-between ${isCurrent ? 'bg-[#0B1528] text-white border-[#0B1528]' : 'bg-white border-slate-200'}`}>
              <div>
                <h2 className="font-display text-lg font-bold">{p.name}</h2>
                <p className="font-mono text-2xl font-bold tabular-nums mt-2 mb-4">
                  {formatKes(p.priceKes)}
                  <span className={`text-xs font-sans font-normal ml-1 ${isCurrent ? 'text-slate-300' : 'text-slate-500'}`}>/month</span>
                </p>
                <ul className="space-y-2 text-xs mb-6">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${isCurrent ? 'text-teal-400' : 'text-teal-600'}`} />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {isOwner && (
                <button
                  type="button"
                  disabled={isCurrent || changing === p.slug}
                  onClick={() => handleChangePlan(p.slug)}
                  className={`w-full py-2 text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50 ${
                    isCurrent
                      ? 'bg-teal-500/20 text-teal-200 cursor-default'
                      : 'bg-teal-600 hover:bg-teal-700 text-white'
                  }`}
                >
                  {isCurrent ? 'Current plan' : changing === p.slug ? 'Updating...' : `Switch to ${p.name}`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {data.paymentHistory.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-[#0B1528]">Subscription payment history</h2>
          </div>
          <div className="divide-y divide-slate-100 text-sm">
            {data.paymentHistory.map((h) => (
              <div key={h.id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-[#0B1528]">{h.planName} plan · <span className="font-mono text-xs">{h.reference}</span></p>
                  <p className="text-xs text-slate-500 capitalize">{h.status.replace('_', ' ')} · {formatDateShort(h.createdAt)}</p>
                </div>
                <p className="font-mono font-semibold text-[#0B1528] tabular-nums">{formatKes(h.amountKes)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
