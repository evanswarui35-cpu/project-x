import React, { useEffect, useState, useCallback } from 'react';
import { Copy, Check, RefreshCw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTimeShort, ORDER_STATUS_LABELS, ORDER_STATUS_TEXT_COLOR, type OrderStatus } from '../shared/types.ts';
import { MapPanel } from './MapPanel.tsx';

interface TrackingDriver {
  id: number;
  fullName: string;
  phone: string;
  vehicleReg: string | null;
  hasRealLocation: boolean;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastLocationUpdatedAt: string | null;
}

interface ActiveOrder {
  id: number;
  orderNumber: string;
  customerName: string;
  deliveryAddress: string;
  status: OrderStatus;
  trackingToken: string;
  estimatedWindow: string;
}

export const TrackingModule: React.FC<{ businessId: number }> = ({ businessId }) => {
  const [drivers, setDrivers] = useState<TrackingDriver[]>([]);
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/biz/tracking', {
        headers: { 'x-business-id': String(businessId) },
      });
      if (res.ok) {
        const json = await res.json();
        setDrivers(json.drivers || []);
        setOrders(json.activeOrders || []);
      }
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const realMarkers = drivers
    .filter((d) => d.hasRealLocation && d.lastLatitude !== null && d.lastLongitude !== null)
    .map((d) => ({
      id: d.id,
      lat: d.lastLatitude!,
      lng: d.lastLongitude!,
      label: d.fullName,
      sublabel: `${d.vehicleReg || 'No vehicle'} · Updated ${formatDateTimeShort(d.lastLocationUpdatedAt)}`,
    }));

  const copyLink = async (o: ActiveOrder) => {
    await navigator.clipboard.writeText(`${window.location.origin}/#/track/${o.trackingToken}`);
    setCopiedId(o.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Delivery tracking map</h1>
          <p className="text-sm text-slate-600">
            Displays real GPS locations only after a driver grants permission inside their Mobile Driver Portal.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1528] bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh locations
        </button>
      </div>

      <MapPanel markers={realMarkers} heightClass="h-[420px]" />

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-[#0B1528]">Driver GPS consent status</h2>
          </div>
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading drivers...</div>
          ) : drivers.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">No drivers registered.</div>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {drivers.map((d) => (
                <div key={d.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-[#0B1528]">{d.fullName}</p>
                    <p className="text-xs text-slate-500">{d.phone}{d.vehicleReg ? ` · ${d.vehicleReg}` : ''}</p>
                  </div>
                  <div className="text-right text-xs">
                    {d.hasRealLocation ? (
                      <>
                        <p className="font-semibold text-emerald-700">GPS active</p>
                        <p className="text-slate-500">{formatDateTimeShort(d.lastLocationUpdatedAt)}</p>
                      </>
                    ) : (
                      <p className="text-slate-500">Awaiting consent</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-[#0B1528]">Active deliveries &amp; links</h2>
          </div>
          {orders.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">No deliveries currently in progress.</div>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {orders.map((o) => (
                <div key={o.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold text-[#0B1528]">
                      {o.orderNumber} · <span className={`font-sans ${ORDER_STATUS_TEXT_COLOR[o.status]}`}>{ORDER_STATUS_LABELS[o.status]}</span>
                    </p>
                    <p className="text-xs text-slate-600 truncate mt-0.5">{o.customerName} — {o.deliveryAddress}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyLink(o)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded hover:bg-slate-50 shrink-0 cursor-pointer"
                  >
                    {copiedId === o.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === o.id ? 'Copied' : 'Share link'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
