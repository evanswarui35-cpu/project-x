import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  MapPin,
  Navigation,
  Phone,
  AlertTriangle,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatDateTimeShort,
  formatKes,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TEXT_COLOR,
  type OrderStatus,
} from '../shared/types.ts';
import { SignaturePad } from './SignaturePad.tsx';

interface DriverProfile {
  id: number;
  fullName: string;
  phone: string;
  locationConsentGranted: boolean;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastLocationUpdatedAt: string | null;
}

interface DriverOrder {
  id: number;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryInstructions: string;
  scheduledDate: string;
  estimatedWindow: string;
  orderValueKes: number;
  deliveryChargeKes: number;
  paymentMethod: string;
  paymentStatus: string;
  status: OrderStatus;
  vehicleReg: string | null;
}

export const DriverMobileView: React.FC<{ businessId: number }> = ({ businessId }) => {
  const [driver, setDriver] = useState<DriverProfile | null>(null);
  const [orders, setOrders] = useState<DriverOrder[]>([]);
  const [tab, setTab] = useState<'active' | 'done' | 'gps'>('active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // PoD modal state
  const [podOrder, setPodOrder] = useState<DriverOrder | null>(null);
  const [recipientName, setRecipientName] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [acknowledged, setAcknowledged] = useState(true);
  const [submittingPod, setSubmittingPod] = useState(false);

  // Problem reporting state
  const [problemOrder, setProblemOrder] = useState<DriverOrder | null>(null);
  const [problemReason, setProblemReason] = useState('');

  const [gpsBusy, setGpsBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/biz/driver-portal', {
        headers: { 'x-business-id': String(businessId) },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load driver portal.');
      setDriver(json.driver);
      setOrders(json.orders || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assigned deliveries.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const updateOrderStatus = async (orderId: number, status: OrderStatus, note?: string) => {
    setError('');
    setMsg('');
    const res = await authFetch(`/api/biz/orders/${orderId}/status`, {
      method: 'POST',
      headers: { 'x-business-id': String(businessId) },
      body: JSON.stringify({
        status,
        note: note || `Driver updated status to ${ORDER_STATUS_LABELS[status]}`,
        failureReason: status === 'failed' ? note : undefined,
        latitude: driver?.locationConsentGranted ? driver.lastLatitude ?? undefined : undefined,
        longitude: driver?.locationConsentGranted ? driver.lastLongitude ?? undefined : undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Could not update delivery status.');
      return;
    }
    setMsg(`Order updated to ${ORDER_STATUS_LABELS[status]}.`);
    await load();
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      setError('Delivery photo must be under 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPhotoDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmitPod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podOrder) return;
    setSubmittingPod(true);
    setError('');
    try {
      const res = await authFetch(`/api/biz/orders/${podOrder.id}/pod`, {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({
          recipientName,
          signatureDataUrl,
          photoDataUrl,
          deliveryNotes,
          acknowledged,
          latitude: driver?.locationConsentGranted ? driver.lastLatitude ?? undefined : undefined,
          longitude: driver?.locationConsentGranted ? driver.lastLongitude ?? undefined : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save proof of delivery.');
      setPodOrder(null);
      setRecipientName('');
      setSignatureDataUrl('');
      setPhotoDataUrl('');
      setDeliveryNotes('');
      setMsg('Delivery confirmed and proof of delivery saved.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save proof of delivery.');
    } finally {
      setSubmittingPod(false);
    }
  };

  const handleShareRealGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by this browser.');
      return;
    }
    setGpsBusy(true);
    setError('');
    setMsg('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await authFetch('/api/biz/drivers/location', {
            method: 'POST',
            headers: { 'x-business-id': String(businessId) },
            body: JSON.stringify({
              consentGranted: true,
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
            }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || 'Could not update GPS location.');
          setMsg('Your real device GPS location has been shared with dispatch.');
          await load();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to save GPS coordinates.');
        } finally {
          setGpsBusy(false);
        }
      },
      (geoErr) => {
        setGpsBusy(false);
        setError(`Location permission denied or unavailable (${geoErr.message}).`);
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const handleStopGps = async () => {
    setGpsBusy(true);
    try {
      await authFetch('/api/biz/drivers/location', {
        method: 'POST',
        headers: { 'x-business-id': String(businessId) },
        body: JSON.stringify({ consentGranted: false }),
      });
      setMsg('GPS sharing stopped and saved coordinates cleared.');
      await load();
    } finally {
      setGpsBusy(false);
    }
  };

  const activeOrders = orders.filter((o) => !['delivered', 'failed', 'cancelled'].includes(o.status));
  const completedOrders = orders.filter((o) => ['delivered', 'failed', 'cancelled'].includes(o.status));

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading driver deliveries...</div>;
  }

  if (!driver) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-xl">
        <h1 className="font-display text-xl font-bold text-[#0B1528] mb-2">No driver profile linked</h1>
        <p className="text-sm text-slate-600">
          Ask your Business Owner to register your Google email address inside <strong>Drivers</strong> to link
          assigned deliveries to this mobile portal.
        </p>
      </div>
    );
  }

  return (
    <div className="pb-20 max-w-4xl mx-auto space-y-5">
      <div>
        <p className="text-xs font-medium text-teal-700">Driver mobile portal</p>
        <h1 className="font-display text-2xl font-bold text-[#0B1528]">{driver.fullName}</h1>
        <p className="text-sm text-slate-600">
          {activeOrders.length} active · {completedOrders.length} completed/closed
        </p>
      </div>

      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-lg px-4 py-3">{msg}</div>}
      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>}

      {/* Top Segmented Tabs on Desktop */}
      <div className="hidden sm:flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg w-fit">
        <button type="button" onClick={() => setTab('active')} className={`px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${tab === 'active' ? 'bg-white text-[#0B1528] shadow-sm' : 'text-slate-600'}`}>
          Active ({activeOrders.length})
        </button>
        <button type="button" onClick={() => setTab('done')} className={`px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${tab === 'done' ? 'bg-white text-[#0B1528] shadow-sm' : 'text-slate-600'}`}>
          Completed ({completedOrders.length})
        </button>
        <button type="button" onClick={() => setTab('gps')} className={`px-4 py-2 text-xs font-semibold rounded-md cursor-pointer ${tab === 'gps' ? 'bg-white text-[#0B1528] shadow-sm' : 'text-slate-600'}`}>
          Location consent
        </button>
      </div>

      {tab === 'active' && (
        <div className="grid md:grid-cols-2 gap-4">
          {activeOrders.length === 0 ? (
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No active deliveries assigned to you right now.
            </div>
          ) : (
            activeOrders.map((o) => (
              <div key={o.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-bold text-[#0B1528]">{o.orderNumber}</p>
                    <p className={`text-xs font-semibold mt-0.5 ${ORDER_STATUS_TEXT_COLOR[o.status]}`}>
                      {ORDER_STATUS_LABELS[o.status]}
                    </p>
                  </div>
                  <p className="font-mono text-sm font-semibold text-[#0B1528] tabular-nums">
                    {formatKes(o.orderValueKes + o.deliveryChargeKes)}
                  </p>
                </div>

                <div className="space-y-1.5 text-sm">
                  <p className="font-semibold text-[#0B1528]">{o.customerName}</p>
                  <p className="text-slate-600 flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    <span>{o.deliveryAddress}</span>
                  </p>
                  <a
                    href={`tel:${o.customerPhone.replace(/\s+/g, '')}`}
                    className="inline-flex items-center gap-2 text-teal-700 font-mono text-sm font-medium min-h-[40px]"
                  >
                    <Phone className="w-4 h-4" />
                    {o.customerPhone}
                  </a>
                  {o.deliveryInstructions && (
                    <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-3">{o.deliveryInstructions}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 pt-2">
                  {o.status === 'assigned' && (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(o.id, 'accepted')}
                      className="w-full min-h-[48px] rounded-xl bg-[#0B1528] text-white text-sm font-semibold cursor-pointer"
                    >
                      Accept delivery
                    </button>
                  )}
                  {o.status === 'accepted' && (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(o.id, 'picked_up')}
                      className="w-full min-h-[48px] rounded-xl bg-[#0B1528] text-white text-sm font-semibold cursor-pointer"
                    >
                      Mark picked up
                    </button>
                  )}
                  {o.status === 'picked_up' && (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(o.id, 'in_transit')}
                      className="w-full min-h-[48px] rounded-xl bg-teal-600 text-white text-sm font-semibold cursor-pointer"
                    >
                      Start transit
                    </button>
                  )}
                  {['accepted', 'picked_up', 'in_transit'].includes(o.status) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPodOrder(o);
                        setRecipientName(o.customerName);
                      }}
                      className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                    >
                      Confirm delivered &amp; capture proof
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setProblemOrder(o);
                      setProblemReason('');
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-red-200 text-red-700 text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    Report delivery problem
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'done' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {completedOrders.length === 0 ? (
            <p className="p-8 text-sm text-slate-500 text-center">No completed deliveries yet.</p>
          ) : (
            completedOrders.map((o) => (
              <div key={o.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#0B1528]">{o.orderNumber}</p>
                  <p className="text-sm text-slate-800">{o.customerName}</p>
                  <p className="text-xs text-slate-500">{o.deliveryAddress}</p>
                </div>
                <span className={`text-xs font-semibold ${ORDER_STATUS_TEXT_COLOR[o.status]}`}>
                  {ORDER_STATUS_LABELS[o.status]}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'gps' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Navigation className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1528]">Real device GPS consent</h2>
              <p className="text-sm text-slate-600 mt-1">
                Location sharing is strictly optional and only uses your real browser GPS coordinates when
                you tap the button below. You can turn it off at any time.
              </p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm space-y-1">
            <p className="font-medium text-[#0B1528]">
              Status: {driver.locationConsentGranted ? 'Sharing active' : 'Not sharing'}
            </p>
            {driver.locationConsentGranted && driver.lastLatitude !== null && driver.lastLongitude !== null && (
              <>
                <p className="font-mono text-xs text-slate-600">
                  {driver.lastLatitude.toFixed(5)}, {driver.lastLongitude.toFixed(5)}
                </p>
                <p className="text-xs text-slate-500">
                  Last updated: {formatDateTimeShort(driver.lastLocationUpdatedAt)}
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              disabled={gpsBusy}
              onClick={handleShareRealGps}
              className="flex-1 min-h-[48px] px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {gpsBusy ? 'Requesting GPS...' : 'Grant consent & share current location'}
            </button>
            {driver.locationConsentGranted && (
              <button
                type="button"
                disabled={gpsBusy}
                onClick={handleStopGps}
                className="min-h-[48px] px-5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold cursor-pointer"
              >
                Stop sharing
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Thumb Navigation */}
      <nav className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 grid grid-cols-3 h-16">
        <button type="button" onClick={() => setTab('active')} className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${tab === 'active' ? 'text-teal-700' : 'text-slate-500'}`}>
          <ClipboardList className="w-5 h-5" />
          <span>Active</span>
        </button>
        <button type="button" onClick={() => setTab('done')} className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${tab === 'done' ? 'text-teal-700' : 'text-slate-500'}`}>
          <CheckCircle2 className="w-5 h-5" />
          <span>Done</span>
        </button>
        <button type="button" onClick={() => setTab('gps')} className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${tab === 'gps' ? 'text-teal-700' : 'text-slate-500'}`}>
          <Navigation className="w-5 h-5" />
          <span>Location</span>
        </button>
      </nav>

      {/* Proof of Delivery Modal */}
      {podOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0B1528]">
                Proof of delivery · {podOrder.orderNumber}
              </h2>
              <button type="button" onClick={() => setPodOrder(null)} className="text-slate-500 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmitPod} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Recipient full name</label>
                <input
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <SignaturePad onChange={setSignatureDataUrl} />
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Delivery photo (optional, PNG/JPEG)</label>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhotoChange} className="text-xs text-slate-600" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Delivery notes</label>
                <textarea rows={2} value={deliveryNotes} onChange={(e) => setDeliveryNotes(e.target.value)} placeholder="Left at reception / verified cylinder seal" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" required checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} className="mt-0.5 rounded text-teal-600" />
                <span>I confirm the goods were handed over and acknowledged by the recipient.</span>
              </label>
              <button type="submit" disabled={submittingPod} className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60">
                {submittingPod ? 'Saving confirmation...' : 'Confirm delivery'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Report Problem Modal */}
      {problemOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0B1528]">Report delivery issue · {problemOrder.orderNumber}</h2>
            <textarea
              rows={3}
              required
              value={problemReason}
              onChange={(e) => setProblemReason(e.target.value)}
              placeholder="e.g. Customer unreachable, wrong gate, premises closed..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setProblemOrder(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  if (!problemReason.trim()) return;
                  await updateOrderStatus(problemOrder.id, 'failed', problemReason.trim());
                  setProblemOrder(null);
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
              >
                Submit failed report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
