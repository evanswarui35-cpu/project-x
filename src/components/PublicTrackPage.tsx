import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Truck } from 'lucide-react';
import {
  formatDateShort,
  formatDateTimeShort,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TEXT_COLOR,
  VEHICLE_TYPE_LABELS,
  type OrderStatus,
} from '../shared/types.ts';
import { MapPanel } from './MapPanel.tsx';

interface TrackingData {
  orderNumber: string;
  businessName: string;
  status: OrderStatus;
  scheduledDate: string;
  estimatedWindow: string;
  area: string;
  driverFirstName: string | null;
  vehicleType: string | null;
  vehicleReg: string | null;
  location: { lat: number; lng: number; updatedAt: string | null } | null;
  history: Array<{ newStatus: OrderStatus; note: string; createdAt: string }>;
}

export const PublicTrackPage: React.FC<{ token: string; onBack: () => void }> = ({ token, onBack }) => {
  const [data, setData] = useState<TrackingData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/public/track/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Tracking link not found.');
        return json;
      })
      .then((json) => {
        setData(json.tracking);
        setError('');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load tracking status.'))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="min-h-screen bg-[#F6F8FA] text-slate-900">
      <header className="bg-[#0B1528] text-white border-b border-white/10">
        <div className="max-w-4xl mx-auto px-6 h-16 flex items-center justify-between">
          <span className="font-display text-lg font-bold">DispatchPro</span>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Home
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-10">
        {loading && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
            Loading delivery status...
          </div>
        )}

        {!loading && error && (
          <div className="bg-white border border-red-200 rounded-xl p-8">
            <h1 className="font-display text-xl font-bold text-[#0B1528] mb-2">Tracking link unavailable</h1>
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}

        {!loading && data && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
              <p className="text-xs font-medium text-slate-500 mb-1">
                {data.businessName} · Delivery tracking
              </p>
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <h1 className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums">
                  {data.orderNumber}
                </h1>
                <span className={`text-sm font-semibold ${ORDER_STATUS_TEXT_COLOR[data.status]}`}>
                  {ORDER_STATUS_LABELS[data.status]}
                </span>
              </div>

              <div className="grid sm:grid-cols-3 gap-6 mt-6 pt-6 border-t border-slate-200 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Scheduled date</p>
                  <p className="font-medium text-[#0B1528] mt-1">
                    {formatDateShort(data.scheduledDate)}
                    {data.estimatedWindow ? ` · ${data.estimatedWindow}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Delivery area</p>
                  <p className="font-medium text-[#0B1528] mt-1">{data.area}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Assigned courier</p>
                  <p className="font-medium text-[#0B1528] mt-1 inline-flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-teal-600" />
                    {data.driverFirstName || 'Pending assignment'}
                    {data.vehicleType ? ` · ${VEHICLE_TYPE_LABELS[data.vehicleType] || data.vehicleType}` : ''}
                  </p>
                </div>
              </div>
            </div>

            <MapPanel
              heightClass="h-80"
              markers={
                data.location
                  ? [
                      {
                        id: data.orderNumber,
                        lat: data.location.lat,
                        lng: data.location.lng,
                        label: `${data.driverFirstName || 'Driver'} (shared GPS)`,
                        sublabel: data.location.updatedAt
                          ? `Updated ${formatDateTimeShort(data.location.updatedAt)}`
                          : undefined,
                      },
                    ]
                  : []
              }
              emptyMessage="Live driver GPS is not currently shared for this delivery. Status updates appear in the timeline below."
            />

            <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
              <h2 className="font-display text-lg font-bold text-[#0B1528] mb-5">Status timeline</h2>
              <div className="space-y-4">
                {data.history.map((item, idx) => (
                  <div key={`${item.createdAt}-${idx}`} className="flex items-start gap-3 pb-4 border-b border-slate-100 last:border-b-0 last:pb-0">
                    {item.newStatus === 'delivered' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Clock className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-[#0B1528]">
                        {ORDER_STATUS_LABELS[item.newStatus]}
                      </p>
                      {item.note && <p className="text-sm text-slate-600 mt-0.5">{item.note}</p>}
                      <p className="text-xs text-slate-500 mt-1">{formatDateTimeShort(item.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
