import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Wrench, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateShort, formatKes, todayIso, VEHICLE_TYPE_LABELS } from '../shared/types.ts';

interface VehicleRow {
  id: number;
  registrationNumber: string;
  vehicleType: string;
  makeModel: string;
  status: string;
  lastServiceDate: string;
  nextServiceDate: string;
  mileageKm: number;
  totalExpensesKes: number;
  fuelExpensesKes: number;
  fuelLitres: number;
  maintenanceCount: number;
}

interface MaintenanceRow {
  id: number;
  vehicleId: number;
  serviceType: string;
  serviceDate: string;
  nextServiceDate: string;
  costKes: number;
  vendor: string;
  mileageKm: number;
}

export const FleetModule: React.FC<{ businessId: number; onUpgrade: () => void }> = ({
  businessId,
  onUpgrade,
}) => {
  const [featureEnabled, setFeatureEnabled] = useState(true);
  const [planName, setPlanName] = useState('');
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [maintenance, setMaintenance] = useState<MaintenanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [showMaint, setShowMaint] = useState(false);
  const [saving, setSaving] = useState(false);

  const [vForm, setVForm] = useState({
    registrationNumber: '',
    vehicleType: 'van',
    makeModel: '',
    nextServiceDate: '',
    mileageKm: '0',
    notes: '',
  });
  const [mForm, setMForm] = useState({
    vehicleId: '',
    serviceType: '',
    serviceDate: todayIso(),
    nextServiceDate: '',
    costKes: '0',
    vendor: '',
    mileageKm: '0',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/biz/vehicles', {
        headers: { 'x-business-id': String(businessId) },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load fleet.');
      setFeatureEnabled(json.featureEnabled);
      setPlanName(json.planName);
      setVehicles(json.vehicles || []);
      setMaintenance(json.maintenanceRecords || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load vehicles.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/biz/vehicles', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({
          ...vForm,
          mileageKm: Number(vForm.mileageKm) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not register vehicle.');
      setShowAddVehicle(false);
      setVForm({ registrationNumber: '', vehicleType: 'van', makeModel: '', nextServiceDate: '', mileageKm: '0', notes: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register vehicle.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/biz/maintenance', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({
          vehicleId: Number(mForm.vehicleId),
          serviceType: mForm.serviceType,
          serviceDate: mForm.serviceDate,
          nextServiceDate: mForm.nextServiceDate,
          costKes: Number(mForm.costKes) || 0,
          vendor: mForm.vendor,
          mileageKm: Number(mForm.mileageKm) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not save maintenance.');
      setShowMaint(false);
      setMForm({ vehicleId: '', serviceType: '', serviceDate: todayIso(), nextServiceDate: '', costKes: '0', vendor: '', mileageKm: '0' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log maintenance.');
    } finally {
      setSaving(false);
    }
  };

  const dueSoon = vehicles.filter((v) => {
    if (!v.nextServiceDate) return false;
    const diff = (new Date(v.nextServiceDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    return diff <= 14;
  });

  if (!loading && !featureEnabled) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-2xl">
        <p className="text-xs font-medium text-amber-700 mb-1">Current plan: {planName}</p>
        <h1 className="font-display text-2xl font-bold text-[#0B1528] mb-2">Fleet &amp; maintenance management</h1>
        <p className="text-sm text-slate-600 mb-6">
          Vehicle tracking, service schedules, fuel consumption, and maintenance expense logs are included in
          Business (KSh 1,499/month) and Enterprise (KSh 2,999/month) plans.
        </p>
        <button
          type="button"
          onClick={onUpgrade}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md cursor-pointer"
        >
          Upgrade subscription
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Vehicle &amp; fleet management</h1>
          <p className="text-sm text-slate-600">Track plates, mileage, fuel consumption, service reminders, and costs.</p>
        </div>
        <div className="flex items-center gap-2.5">
          {vehicles.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMForm({ ...mForm, vehicleId: String(vehicles[0].id) });
                setShowMaint(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1528] bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" />
              Log service
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddVehicle(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add vehicle
          </button>
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>}

      {dueSoon.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-900">
          <strong>Maintenance reminder:</strong>{' '}
          {dueSoon.map((v) => `${v.registrationNumber} (due ${formatDateShort(v.nextServiceDate)})`).join(' · ')}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading fleet...</div>
        ) : vehicles.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-600">No vehicles registered yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Plate</th>
                  <th className="py-2.5 px-4 font-medium">Type &amp; Model</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Mileage (km)</th>
                  <th className="py-2.5 px-4 font-medium">Next service</th>
                  <th className="py-2.5 px-4 font-medium text-right">Fuel (L)</th>
                  <th className="py-2.5 px-4 font-medium text-right">Expenses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-[#0B1528]">{v.registrationNumber}</td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-800">{VEHICLE_TYPE_LABELS[v.vehicleType] || v.vehicleType}</p>
                      <p className="text-xs text-slate-500">{v.makeModel || '—'}</p>
                    </td>
                    <td className="py-3 px-4 text-xs capitalize font-medium text-slate-700">{v.status.replace('_', ' ')}</td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums text-slate-700">{v.mileageKm.toLocaleString('en-KE')}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{formatDateShort(v.nextServiceDate)}</td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums text-slate-700">{v.fuelLitres.toFixed(1)}</td>
                    <td className="py-3 px-4 font-mono text-right tabular-nums font-medium text-[#0B1528]">
                      {formatKes(v.totalExpensesKes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {maintenance.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-[#0B1528]">Recent maintenance logs</h2>
          </div>
          <div className="divide-y divide-slate-100 text-sm">
            {maintenance.map((m) => {
              const veh = vehicles.find((v) => v.id === m.vehicleId);
              return (
                <div key={m.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-[#0B1528]">
                      {veh?.registrationNumber || 'Vehicle'} · {m.serviceType}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateShort(m.serviceDate)} · {m.vendor || 'Internal garage'}
                    </p>
                  </div>
                  <p className="font-mono font-semibold text-[#0B1528] tabular-nums">{formatKes(m.costKes)}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showAddVehicle && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1528]">Register vehicle</h2>
              <button type="button" onClick={() => setShowAddVehicle(false)} className="text-slate-500 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleAddVehicle} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Registration number</label>
                <input required value={vForm.registrationNumber} onChange={(e) => setVForm({ ...vForm, registrationNumber: e.target.value })} placeholder="KDG 412B" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono uppercase" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                  <select value={vForm.vehicleType} onChange={(e) => setVForm({ ...vForm, vehicleType: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                    <option value="motorbike">Motorbike</option>
                    <option value="van">Delivery Van</option>
                    <option value="pickup">Pickup Truck</option>
                    <option value="truck">Box Truck</option>
                    <option value="tuk_tuk">Tuk-Tuk</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mileage (km)</label>
                  <input type="number" min="0" value={vForm.mileageKm} onChange={(e) => setVForm({ ...vForm, mileageKm: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Make / Model</label>
                <input value={vForm.makeModel} onChange={(e) => setVForm({ ...vForm, makeModel: e.target.value })} placeholder="Toyota Hiace Cargo" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Next service date</label>
                <input type="date" value={vForm.nextServiceDate} onChange={(e) => setVForm({ ...vForm, nextServiceDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                <button type="button" onClick={() => setShowAddVehicle(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer">{saving ? 'Saving...' : 'Save vehicle'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showMaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1528]">Log maintenance record</h2>
              <button type="button" onClick={() => setShowMaint(false)} className="text-slate-500 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleLogMaintenance} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle</label>
                <select required value={mForm.vehicleId} onChange={(e) => setMForm({ ...mForm, vehicleId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{v.registrationNumber}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Service performed</label>
                <input required value={mForm.serviceType} onChange={(e) => setMForm({ ...mForm, serviceType: e.target.value })} placeholder="Oil change & brake pads" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Service date</label>
                  <input type="date" required value={mForm.serviceDate} onChange={(e) => setMForm({ ...mForm, serviceDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Next service</label>
                  <input type="date" value={mForm.nextServiceDate} onChange={(e) => setMForm({ ...mForm, nextServiceDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cost (KES)</label>
                  <input type="number" min="0" required value={mForm.costKes} onChange={(e) => setMForm({ ...mForm, costKes: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mileage (km)</label>
                  <input type="number" min="0" value={mForm.mileageKm} onChange={(e) => setMForm({ ...mForm, mileageKm: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Garage / vendor</label>
                <input value={mForm.vendor} onChange={(e) => setMForm({ ...mForm, vendor: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                <button type="button" onClick={() => setShowMaint(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer">{saving ? 'Saving...' : 'Save record'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
