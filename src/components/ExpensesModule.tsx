import React, { useEffect, useState, useCallback } from 'react';
import { Plus, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  EXPENSE_CATEGORY_LABELS,
  formatDateShort,
  formatKes,
  todayIso,
  type ExpenseCategory,
} from '../shared/types.ts';

interface ExpenseRow {
  id: number;
  category: ExpenseCategory;
  amountKes: number;
  expenseDate: string;
  description: string;
  vehicleReg: string | null;
  driverName: string | null;
  fuelLitres: number | null;
  receiptDataUrl: string;
}

export const ExpensesModule: React.FC<{ businessId: number; onUpgrade: () => void }> = ({
  businessId,
  onUpgrade,
}) => {
  const [featureEnabled, setFeatureEnabled] = useState(true);
  const [planName, setPlanName] = useState('');
  const [totals, setTotals] = useState({ daily: 0, weekly: 0, monthly: 0 });
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [vehicles, setVehicles] = useState<Array<{ id: number; registrationNumber: string }>>([]);
  const [drivers, setDrivers] = useState<Array<{ id: number; fullName: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    category: 'fuel' as ExpenseCategory,
    amountKes: '',
    expenseDate: todayIso(),
    description: '',
    vehicleId: '',
    driverId: '',
    fuelLitres: '',
    receiptDataUrl: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = { 'x-business-id': String(businessId) };
      const [expRes, vehRes, drvRes] = await Promise.all([
        authFetch('/api/biz/expenses', { headers }),
        authFetch('/api/biz/vehicles', { headers }),
        authFetch('/api/biz/drivers', { headers }),
      ]);
      const json = await expRes.json();
      if (!expRes.ok) throw new Error(json.error || 'Failed to load expenses.');
      setFeatureEnabled(json.featureEnabled);
      setPlanName(json.planName);
      setTotals(json.totals);
      setExpenses(json.expenses || []);
      if (vehRes.ok) setVehicles((await vehRes.json()).vehicles || []);
      if (drvRes.ok) setDrivers((await drvRes.json()).drivers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load expenses.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_200_000) {
      setError('Receipt image must be under 1.2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, receiptDataUrl: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/biz/expenses', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({
          category: form.category,
          amountKes: Number(form.amountKes),
          expenseDate: form.expenseDate,
          description: form.description,
          vehicleId: form.vehicleId ? Number(form.vehicleId) : null,
          driverId: form.driverId ? Number(form.driverId) : null,
          fuelLitres: form.fuelLitres ? Number(form.fuelLitres) : null,
          receiptDataUrl: form.receiptDataUrl,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save expense.');
      setShowAdd(false);
      setForm({ category: 'fuel', amountKes: '', expenseDate: todayIso(), description: '', vehicleId: '', driverId: '', fuelLitres: '', receiptDataUrl: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  if (!loading && !featureEnabled) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-2xl">
        <p className="text-xs font-medium text-amber-700 mb-1">Current plan: {planName}</p>
        <h1 className="font-display text-2xl font-bold text-[#0B1528] mb-2">Expense management</h1>
        <p className="text-sm text-slate-600 mb-6">
          Fuel logs, receipt uploads, driver payouts, parking fees, and daily/weekly/monthly cost summaries
          are included on Business (KSh 1,499/mo) and Enterprise (KSh 2,999/mo) plans.
        </p>
        <button type="button" onClick={onUpgrade} className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 rounded-md cursor-pointer">
          Upgrade subscription
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Expense management</h1>
          <p className="text-sm text-slate-600">Record fuel, repairs, driver allowances, parking, and delivery receipts.</p>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md cursor-pointer">
          <Plus className="w-4 h-4" />
          Record expense
        </button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>}

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Today</p>
          <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums mt-1">{formatKes(totals.daily)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Last 7 days</p>
          <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums mt-1">{formatKes(totals.weekly)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">This month</p>
          <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums mt-1">{formatKes(totals.monthly)}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading expenses...</div>
        ) : expenses.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600">No expenses logged yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium">Description</th>
                  <th className="py-2.5 px-4 font-medium">Vehicle / Driver</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">{formatDateShort(ex.expenseDate)}</td>
                    <td className="py-3 px-4 text-xs font-medium text-[#0B1528] whitespace-nowrap">{EXPENSE_CATEGORY_LABELS[ex.category]}</td>
                    <td className="py-3 px-4 text-slate-700">
                      {ex.description}
                      {ex.fuelLitres ? <span className="ml-2 text-xs text-slate-500 font-mono">({ex.fuelLitres}L)</span> : null}
                      {ex.receiptDataUrl && <span className="ml-2 text-xs text-teal-700">Receipt attached</span>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{ex.vehicleReg || ex.driverName || '—'}</td>
                    <td className="py-3 px-4 font-mono text-right font-semibold text-[#0B1528] tabular-nums whitespace-nowrap">{formatKes(ex.amountKes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1528]">Record operational expense</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-slate-500 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleAdd} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                  <input type="date" required value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount (KES)</label>
                  <input type="number" min="1" required value={form.amountKes} onChange={(e) => setForm({ ...form, amountKes: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                </div>
                {form.category === 'fuel' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Fuel litres</label>
                    <input type="number" step="0.1" min="0" value={form.fuelLitres} onChange={(e) => setForm({ ...form, fuelLitres: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Diesel refill — TotalEnergies Westlands" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle (optional)</label>
                  <select value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    <option value="">None</option>
                    {vehicles.map((v) => <option key={v.id} value={v.id}>{v.registrationNumber}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Driver (optional)</label>
                  <select value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    <option value="">None</option>
                    {drivers.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Receipt photo (optional, PNG/JPEG)</label>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleReceiptChange} className="text-xs text-slate-600" />
              </div>
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer">{saving ? 'Saving...' : 'Save expense'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
