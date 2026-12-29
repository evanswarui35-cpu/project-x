import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatKes } from '../shared/types.ts';

interface CustomerRow {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  orderCount: number;
  totalBilledKes: number;
  totalPaidKes: number;
  outstandingKes: number;
}

export const CustomersModule: React.FC<{ businessId: number }> = ({ businessId }) => {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', phone: '+254 ', email: '', address: '', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/biz/customers', {
        headers: { 'x-business-id': String(businessId) },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load customers.');
      setCustomers(json.customers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch customers.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/biz/customers', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save customer.');
      setShowAdd(false);
      setForm({ name: '', phone: '+254 ', email: '', address: '', notes: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.toLowerCase().includes(search.toLowerCase()) ||
      c.address.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Customer database</h1>
          <p className="text-sm text-slate-600">Track delivery addresses, order history, and outstanding KES balances.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add customer
        </button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>}

      <div className="relative max-w-xs">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, phone, estate..."
          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading customers...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600">No customers found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium">Phone &amp; Email</th>
                  <th className="py-2.5 px-4 font-medium">Address</th>
                  <th className="py-2.5 px-4 font-medium text-right">Orders</th>
                  <th className="py-2.5 px-4 font-medium text-right">Paid</th>
                  <th className="py-2.5 px-4 font-medium text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#0B1528]">{c.name}</p>
                      {c.notes && <p className="text-xs text-slate-500 truncate max-w-[200px]">{c.notes}</p>}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-mono text-slate-800">{c.phone}</p>
                      {c.email && <p className="text-slate-500">{c.email}</p>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[220px] truncate">{c.address}</td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums text-slate-700">{c.orderCount}</td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums text-emerald-700">{formatKes(c.totalPaidKes)}</td>
                    <td className={`py-3 px-4 font-mono text-right tabular-nums font-semibold ${c.outstandingKes > 0 ? 'text-amber-700' : 'text-slate-600'}`}>
                      {formatKes(c.outstandingKes)}
                    </td>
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
              <h2 className="font-display text-lg font-bold text-[#0B1528]">Add customer</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-slate-500 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleAdd} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full name / business</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email (optional)</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Delivery address</label>
                <input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer">{saving ? 'Saving...' : 'Save customer'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
