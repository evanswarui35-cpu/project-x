import React, { useEffect, useState, useCallback } from 'react';
import { Plus, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateShort } from '../shared/types.ts';

interface DriverRow {
  id: number;
  fullName: string;
  phone: string;
  email: string;
  licenseNumber: string;
  licenseExpiry: string;
  assignedVehicleId: number | null;
  vehicleReg: string | null;
  status: 'active' | 'inactive';
  locationConsentGranted: boolean;
  isDemo: boolean;
  stats: { total: number; delivered: number; failed: number; active: number };
}

export const DriversModule: React.FC<{ businessId: number }> = ({ businessId }) => {
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [vehicles, setVehicles] = useState<Array<{ id: number; registrationNumber: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    phone: '+254 ',
    email: '',
    licenseNumber: '',
    licenseExpiry: '',
    assignedVehicleId: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = { 'x-business-id': String(businessId) };
      const [drvRes, vehRes] = await Promise.all([
        authFetch('/api/biz/drivers', { headers }),
        authFetch('/api/biz/vehicles', { headers }),
      ]);
      const drvJson = await drvRes.json();
      if (!drvRes.ok) throw new Error(drvJson.error || 'Failed to load drivers.');
      setDrivers(drvJson.drivers || []);
      if (vehRes.ok) {
        const vJson = await vehRes.json();
        setVehicles(vJson.vehicles || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load drivers.');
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
      const res = await authFetch('/api/biz/drivers', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({
          ...form,
          assignedVehicleId: form.assignedVehicleId ? Number(form.assignedVehicleId) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not register driver.');
      setShowAdd(false);
      setForm({ fullName: '', phone: '+254 ', email: '', licenseNumber: '', licenseExpiry: '', assignedVehicleId: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register driver.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (drv: DriverRow) => {
    setError('');
    const res = await authFetch(`/api/biz/drivers/${drv.id}`, {
      method: 'PATCH',
      headers: { 'x-business-id': String(businessId) },
      body: JSON.stringify({ status: drv.status === 'active' ? 'inactive' : 'active' }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Could not update driver status.');
      return;
    }
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Driver management</h1>
          <p className="text-sm text-slate-600">
            Register drivers with licence details. Adding their Google email links them to the mobile Driver Portal.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Register driver
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading drivers...</div>
        ) : drivers.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600">
            No drivers registered yet. Add your first driver to start assigning deliveries.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Driver</th>
                  <th className="py-2.5 px-4 font-medium">Contact</th>
                  <th className="py-2.5 px-4 font-medium">Licence</th>
                  <th className="py-2.5 px-4 font-medium">Vehicle</th>
                  <th className="py-2.5 px-4 font-medium text-right">Delivered</th>
                  <th className="py-2.5 px-4 font-medium text-right">Failed</th>
                  <th className="py-2.5 px-4 font-medium">GPS</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drivers.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-medium text-[#0B1528]">{d.fullName}</td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-mono text-slate-800">{d.phone}</p>
                      <p className="text-slate-500">{d.email || 'No linked email'}</p>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-mono text-slate-800">{d.licenseNumber}</p>
                      <p className="text-slate-500">{d.licenseExpiry ? `Exp ${formatDateShort(d.licenseExpiry)}` : 'No expiry set'}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{d.vehicleReg || 'Unassigned'}</td>
                    <td className="py-3 px-4 font-mono text-right text-emerald-700 font-semibold tabular-nums">
                      {d.stats.delivered}
                    </td>
                    <td className="py-3 px-4 font-mono text-right text-red-700 font-semibold tabular-nums">
                      {d.stats.failed}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {d.locationConsentGranted ? 'Shared' : 'Not shared'}
                    </td>
                    <td className={`py-3 px-4 text-xs font-semibold capitalize ${d.status === 'active' ? 'text-emerald-700' : 'text-slate-500'}`}>
                      {d.status}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleStatus(d)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#0B1528] border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                      >
                        {d.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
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
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1528]">Register driver</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="text-slate-500 hover:text-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone number</label>
                  <input
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Google email (for Driver Portal)</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    placeholder="driver@gmail.com"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Driving licence number</label>
                  <input
                    required
                    value={form.licenseNumber}
                    onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono"
                    placeholder="DL-KE-..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Licence expiry</label>
                  <input
                    type="date"
                    value={form.licenseExpiry}
                    onChange={(e) => setForm({ ...form, licenseExpiry: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Assign vehicle (optional)</label>
                <select
                  value={form.assignedVehicleId}
                  onChange={(e) => setForm({ ...form, assignedVehicleId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">No vehicle assigned</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>{v.registrationNumber}</option>
                  ))}
                </select>
              </div>
              <div className="pt-3 flex justify-end gap-2.5 border-t border-slate-200">
                <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer disabled:opacity-60">
                  {saving ? 'Saving...' : 'Save driver'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
