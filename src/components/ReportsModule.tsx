import React, { useEffect, useState, useCallback } from 'react';
import { Download, Printer } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateShort, formatKes, ORDER_STATUS_LABELS, type OrderStatus } from '../shared/types.ts';

interface ReportPayload {
  advancedEnabled: boolean;
  planName: string;
  summary: {
    totalOrders: number;
    delivered: number;
    failed: number;
    successRate: number;
    totalRevenue: number;
    totalExpenses: number;
    netOperatingMarginKes: number;
  };
  driverPerformance: Array<{ name: string; total: number; delivered: number; failed: number; valueKes: number }>;
  failedOrders: Array<{ orderNumber: string; customerName: string; scheduledDate: string; driverName: string; reason: string }>;
  orders: Array<{
    orderNumber: string;
    scheduledDate: string;
    customerName: string;
    status: OrderStatus;
    paymentStatus: string;
    orderValueKes: number;
    deliveryChargeKes: number;
    driverName: string;
    vehicleReg: string;
  }>;
}

export const ReportsModule: React.FC<{ businessId: number }> = ({ businessId }) => {
  const [data, setData] = useState<ReportPayload | null>(null);
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/biz/reports?from=${from}&to=${to}`, {
        headers: { 'x-business-id': String(businessId) },
      });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [businessId, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const exportCsv = async () => {
    setDownloading(true);
    try {
      const res = await authFetch('/api/biz/reports/export.csv', {
        headers: { 'x-business-id': String(businessId) },
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dispatchpro-report-${to}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Reports &amp; analytics</h1>
          <p className="text-sm text-slate-600">Operational, driver, failed delivery, revenue, and expense summaries.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md" />
          <span className="text-xs text-slate-500">to</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md" />
          <button
            type="button"
            onClick={exportCsv}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1528] bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Exporting...' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">Generating report...</div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Orders in range</p>
              <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums mt-1">{data.summary.totalOrders}</p>
              <p className="text-xs text-slate-500 mt-0.5">{data.summary.successRate}% success rate</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Confirmed revenue</p>
              <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1">{formatKes(data.summary.totalRevenue)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Expenses in range</p>
              <p className="font-mono text-2xl font-semibold text-red-700 tabular-nums mt-1">{formatKes(data.summary.totalExpenses)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Net margin</p>
              <p className="font-mono text-2xl font-semibold text-[#0B1528] tabular-nums mt-1">{formatKes(data.summary.netOperatingMarginKes)}</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="font-display text-base font-bold text-[#0B1528]">Driver performance</h2>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-4 font-medium">Driver</th>
                    <th className="py-2 px-4 font-medium text-right">Total</th>
                    <th className="py-2 px-4 font-medium text-right">Delivered</th>
                    <th className="py-2 px-4 font-medium text-right">Failed</th>
                    <th className="py-2 px-4 font-medium text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.driverPerformance.map((d) => (
                    <tr key={d.name}>
                      <td className="py-2.5 px-4 font-medium text-[#0B1528]">{d.name}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{d.total}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">{d.delivered}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700">{d.failed}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatKes(d.valueKes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="font-display text-base font-bold text-[#0B1528]">Failed deliveries</h2>
              </div>
              {data.failedOrders.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No failed deliveries in this date range.</p>
              ) : (
                <div className="divide-y divide-slate-100 text-sm">
                  {data.failedOrders.map((f) => (
                    <div key={f.orderNumber} className="px-5 py-3">
                      <p className="font-mono text-xs font-semibold text-red-700">
                        {f.orderNumber} · <span className="font-sans text-[#0B1528]">{f.customerName}</span>
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">{f.reason} — {f.driverName} ({formatDateShort(f.scheduledDate)})</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="font-display text-base font-bold text-[#0B1528]">Order ledger ({data.orders.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-left text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-4 font-medium">Order</th>
                    <th className="py-2 px-4 font-medium">Date</th>
                    <th className="py-2 px-4 font-medium">Customer</th>
                    <th className="py-2 px-4 font-medium">Status</th>
                    <th className="py-2 px-4 font-medium">Driver</th>
                    <th className="py-2 px-4 font-medium">Payment</th>
                    <th className="py-2 px-4 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.orders.map((o) => (
                    <tr key={o.orderNumber}>
                      <td className="py-2 px-4 font-mono font-semibold text-[#0B1528]">{o.orderNumber}</td>
                      <td className="py-2 px-4">{formatDateShort(o.scheduledDate)}</td>
                      <td className="py-2 px-4">{o.customerName}</td>
                      <td className="py-2 px-4">{ORDER_STATUS_LABELS[o.status]}</td>
                      <td className="py-2 px-4">{o.driverName}</td>
                      <td className="py-2 px-4 capitalize">{o.paymentStatus}</td>
                      <td className="py-2 px-4 font-mono text-right tabular-nums">{formatKes(o.orderValueKes + o.deliveryChargeKes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
