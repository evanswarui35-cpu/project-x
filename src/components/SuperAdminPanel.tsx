import React, { useEffect, useState, useCallback } from 'react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateShort, formatDateTimeShort, formatKes, type PlanDto } from '../shared/types.ts';

interface AdminOverview {
  metrics: {
    totalBusinesses: number;
    activeBusinesses: number;
    suspendedBusinesses: number;
    activeSubscriptions: number;
    expiredSubscriptions: number;
    totalUsers: number;
    mrrKes: number;
  };
  businesses: Array<{
    id: number;
    name: string;
    industry: string;
    city: string;
    email: string;
    status: string;
    planName: string;
    subscriptionStatus: string;
    createdAt: string;
  }>;
  users: Array<{
    id: number;
    email: string;
    fullName: string;
    isSuperAdmin: boolean;
    isSuspended: boolean;
    createdAt: string;
  }>;
  plans: PlanDto[];
  subscriptionPayments: Array<{
    id: number;
    businessName: string;
    planName: string;
    amountKes: number;
    reference: string;
    status: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    actorEmail: string;
    action: string;
    entityType: string;
    detailsJson: string;
    createdAt: string;
  }>;
  inquiries: Array<{
    id: number;
    name: string;
    businessName: string;
    email: string;
    phone: string;
    message: string;
    createdAt: string;
  }>;
}

export const SuperAdminPanel: React.FC = () => {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'businesses' | 'plans' | 'payments' | 'users' | 'audit' | 'inquiries'>('businesses');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [editingPlan, setEditingPlan] = useState<PlanDto | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await authFetch('/api/admin/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to load admin overview.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Access denied or error loading admin console.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleBusinessStatus = async (id: number, current: string) => {
    const res = await authFetch(`/api/admin/businesses/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: current === 'active' ? 'suspended' : 'active' }),
    });
    if (res.ok) {
      setMsg('Business status updated.');
      await load();
    }
  };

  const toggleUserStatus = async (id: number, isSuspended: boolean) => {
    const res = await authFetch(`/api/admin/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isSuspended: !isSuspended }),
    });
    const json = await res.json();
    if (!res.ok) setError(json.error || 'Could not update user.');
    else {
      setMsg('User status updated.');
      await load();
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    const res = await authFetch(`/api/admin/plans/${editingPlan.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        priceKes: Number(editingPlan.priceKes),
        maxDrivers: Number(editingPlan.maxDrivers),
        maxMonthlyDeliveries: Number(editingPlan.maxMonthlyDeliveries),
        includesFleet: editingPlan.includesFleet,
        includesExpenses: editingPlan.includesExpenses,
        includesAdvancedReports: editingPlan.includesAdvancedReports,
      }),
    });
    const json = await res.json();
    if (!res.ok) setError(json.error || 'Failed to update plan.');
    else {
      setMsg(`Updated ${editingPlan.name} plan.`);
      setEditingPlan(null);
      await load();
    }
  };

  const updateSubPay = async (id: number, status: 'confirmed' | 'failed') => {
    const res = await authFetch(`/api/admin/subscription-payments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setMsg('Subscription payment updated.');
      await load();
    }
  };

  if (error && !data) {
    return <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-6 text-sm">{error}</div>;
  }
  if (!data) {
    return <div className="p-8 text-sm text-slate-500">Loading platform administration...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-teal-700">Platform operations</p>
        <h1 className="font-display text-2xl font-bold text-[#0B1528]">Super Administrator console</h1>
      </div>

      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-lg px-4 py-3">{msg}</div>}
      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Businesses</p>
          <p className="font-mono text-2xl font-bold text-[#0B1528] tabular-nums mt-1">{data.metrics.totalBusinesses}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Active subs</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">{data.metrics.activeSubscriptions}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Expired subs</p>
          <p className="font-mono text-2xl font-bold text-amber-700 tabular-nums mt-1">{data.metrics.expiredSubscriptions}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Users</p>
          <p className="font-mono text-2xl font-bold text-[#0B1528] tabular-nums mt-1">{data.metrics.totalUsers}</p>
        </div>
        <div className="bg-[#0B1528] text-white rounded-xl p-4">
          <p className="text-xs text-slate-300">Monthly recurring revenue</p>
          <p className="font-mono text-2xl font-bold text-teal-400 tabular-nums mt-1">{formatKes(data.metrics.mrrKes)}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 p-1 bg-slate-200/80 rounded-lg w-fit">
        {(['businesses', 'plans', 'payments', 'users', 'audit', 'inquiries'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 text-xs font-semibold capitalize rounded-md cursor-pointer ${
              tab === t ? 'bg-white text-[#0B1528] shadow-sm' : 'text-slate-600'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'businesses' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">Business</th>
                <th className="py-2.5 px-4 font-medium">Industry / City</th>
                <th className="py-2.5 px-4 font-medium">Plan</th>
                <th className="py-2.5 px-4 font-medium">Registered</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.businesses.map((b) => (
                <tr key={b.id}>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#0B1528]">{b.name}</p>
                    <p className="text-xs text-slate-500">{b.email}</p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">{b.industry} · {b.city}</td>
                  <td className="py-3 px-4 text-xs">{b.planName} ({b.subscriptionStatus})</td>
                  <td className="py-3 px-4 text-xs text-slate-500">{formatDateShort(b.createdAt)}</td>
                  <td className={`py-3 px-4 text-xs font-semibold capitalize ${b.status === 'active' ? 'text-emerald-700' : 'text-red-700'}`}>{b.status}</td>
                  <td className="py-3 px-4 text-right">
                    <button type="button" onClick={() => toggleBusinessStatus(b.id, b.status)} className="px-2.5 py-1 text-xs border border-slate-300 rounded hover:bg-slate-50 cursor-pointer">
                      {b.status === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'plans' && (
        <div className="grid md:grid-cols-3 gap-5">
          {data.plans.map((p) => (
            <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex justify-between items-baseline">
                <h3 className="font-display font-bold text-lg text-[#0B1528]">{p.name}</h3>
                <span className="font-mono font-bold text-teal-700">{formatKes(p.priceKes)}</span>
              </div>
              <p className="text-xs text-slate-600">
                Max drivers: <strong>{p.maxDrivers}</strong> · Monthly orders: <strong>{p.maxMonthlyDeliveries}</strong>
              </p>
              <button type="button" onClick={() => setEditingPlan({ ...p })} className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer">
                Modify prices &amp; limits
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          {data.subscriptionPayments.length === 0 ? (
            <p className="p-8 text-sm text-slate-500">No subscription payment references submitted yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Business</th>
                  <th className="py-2.5 px-4 font-medium">Plan</th>
                  <th className="py-2.5 px-4 font-medium">Reference</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.subscriptionPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-medium">{p.businessName}</td>
                    <td className="py-3 px-4 text-xs">{p.planName}</td>
                    <td className="py-3 px-4 font-mono text-xs">{p.reference}</td>
                    <td className="py-3 px-4 font-mono text-right">{formatKes(p.amountKes)}</td>
                    <td className="py-3 px-4 text-xs capitalize">{p.status.replace('_', ' ')}</td>
                    <td className="py-3 px-4 text-right space-x-1">
                      {p.status === 'pending_verification' && (
                        <>
                          <button type="button" onClick={() => updateSubPay(p.id, 'confirmed')} className="px-2 py-1 text-xs border border-emerald-200 text-emerald-700 rounded cursor-pointer">Approve</button>
                          <button type="button" onClick={() => updateSubPay(p.id, 'failed')} className="px-2 py-1 text-xs border border-red-200 text-red-700 rounded cursor-pointer">Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">User</th>
                <th className="py-2.5 px-4 font-medium">Admin</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-4">
                    <p className="font-medium text-[#0B1528]">{u.fullName || 'User'}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </td>
                  <td className="py-3 px-4 text-xs">{u.isSuperAdmin ? 'Super Admin' : 'Member'}</td>
                  <td className={`py-3 px-4 text-xs font-semibold ${u.isSuspended ? 'text-red-700' : 'text-emerald-700'}`}>
                    {u.isSuspended ? 'Suspended' : 'Active'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button type="button" onClick={() => toggleUserStatus(u.id, u.isSuspended)} className="px-2.5 py-1 text-xs border border-slate-300 rounded cursor-pointer">
                      {u.isSuspended ? 'Restore' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
          {data.auditLogs.map((l) => (
            <div key={l.id} className="px-5 py-3 flex flex-wrap justify-between gap-2">
              <div>
                <p className="font-mono font-semibold text-[#0B1528]">{l.action} · {l.entityType}</p>
                <p className="text-slate-600">{l.actorEmail || 'system'} — {l.detailsJson}</p>
              </div>
              <span className="text-slate-500">{formatDateTimeShort(l.createdAt)}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'inquiries' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 text-sm">
          {data.inquiries.length === 0 ? (
            <p className="p-8 text-slate-500">No contact inquiries submitted yet.</p>
          ) : (
            data.inquiries.map((inq) => (
              <div key={inq.id} className="p-5 space-y-1">
                <p className="font-semibold text-[#0B1528]">{inq.name}{inq.businessName ? ` — ${inq.businessName}` : ''}</p>
                <p className="text-xs text-slate-500">{inq.email} · {inq.phone} · {formatDateTimeShort(inq.createdAt)}</p>
                <p className="text-sm text-slate-700 pt-1">{inq.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {editingPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSavePlan} className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0B1528]">Edit {editingPlan.name} plan</h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly price (KES)</label>
              <input type="number" min="0" value={editingPlan.priceKes} onChange={(e) => setEditingPlan({ ...editingPlan, priceKes: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Max drivers</label>
                <input type="number" min="1" value={editingPlan.maxDrivers} onChange={(e) => setEditingPlan({ ...editingPlan, maxDrivers: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Monthly orders</label>
                <input type="number" min="1" value={editingPlan.maxMonthlyDeliveries} onChange={(e) => setEditingPlan({ ...editingPlan, maxMonthlyDeliveries: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setEditingPlan(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer">Save plan</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
