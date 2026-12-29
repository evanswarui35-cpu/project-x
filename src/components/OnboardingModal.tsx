import React, { useState, useEffect } from 'react';
import { authFetch } from '../lib/firebase.ts';
import { formatKes, KENYAN_INDUSTRIES, type PlanDto } from '../shared/types.ts';

interface OnboardingModalProps {
  userEmail: string;
  userName: string;
  onComplete: () => void;
  onSignOut: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  userEmail,
  userName,
  onComplete,
  onSignOut,
}) => {
  const [plans, setPlans] = useState<PlanDto[]>([]);
  const [form, setForm] = useState({
    name: '',
    industry: KENYAN_INDUSTRIES[0],
    phone: '+254 ',
    email: userEmail,
    address: '',
    city: 'Nairobi',
    registrationNumber: '',
    planSlug: 'business' as 'basic' | 'business' | 'enterprise',
    loadDemoData: true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/plans')
      .then((r) => (r.ok ? r.json() : { plans: [] }))
      .then((d) => {
        if (Array.isArray(d.plans)) setPlans(d.plans);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await authFetch('/api/onboarding/business', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create workspace.');
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete onboarding.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FA] py-10 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <p className="font-display text-xl font-bold text-[#0B1528]">DispatchPro</p>
            <p className="text-xs text-slate-500">Signed in as {userName || userEmail}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="text-sm font-medium text-slate-600 hover:text-[#0B1528] cursor-pointer"
          >
            Sign out
          </button>
        </div>

        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8 space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#0B1528]">
              Set up your delivery business
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Create your isolated business workspace and select a starting KES plan.
            </p>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Business name</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Kilimani Water & Gas Ltd"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Industry</label>
              <select
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {KENYAN_INDUSTRIES.map((ind) => (
                  <option key={ind} value={ind}>{ind}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Business phone</label>
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+254 712 345 678"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Business email</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">City / Town</label>
              <input
                required
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Nairobi"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Depot / office address</label>
              <input
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Mombasa Rd, Industrial Area, Nairobi"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">Choose subscription plan (KES)</p>
            <div className="grid sm:grid-cols-3 gap-3">
              {(plans.length > 0
                ? plans
                : [
                    { slug: 'basic', name: 'Basic', priceKes: 799, maxDrivers: 2, maxMonthlyDeliveries: 100 },
                    { slug: 'business', name: 'Business', priceKes: 1499, maxDrivers: 10, maxMonthlyDeliveries: 1000 },
                    { slug: 'enterprise', name: 'Enterprise', priceKes: 2999, maxDrivers: 30, maxMonthlyDeliveries: 10000 },
                  ]
              ).map((p) => {
                const selected = form.planSlug === p.slug;
                return (
                  <button
                    key={p.slug}
                    type="button"
                    onClick={() => setForm({ ...form, planSlug: p.slug as 'basic' | 'business' | 'enterprise' })}
                    className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'border-teal-600 bg-teal-50/70'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <p className="font-display font-bold text-sm text-[#0B1528]">{p.name}</p>
                    <p className="font-mono text-lg font-semibold text-[#0B1528] tabular-nums mt-1">
                      {formatKes(p.priceKes)}
                      <span className="text-xs font-sans font-normal text-slate-500">/mo</span>
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      {p.maxDrivers} drivers · {p.maxMonthlyDeliveries.toLocaleString('en-KE')} orders
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.loadDemoData}
              onChange={(e) => setForm({ ...form, loadDemoData: e.target.checked })}
              className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-600"
            />
            <span className="text-sm text-slate-700">
              Load clearly marked sample Kenyan demonstration data (orders, drivers, vehicles, payments &amp;
              expenses) so I can explore the dashboard right away. You can remove it in one click anytime.
            </span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto px-6 py-3 text-sm font-semibold text-white bg-[#0B1528] hover:bg-[#13223D] rounded-md transition-colors disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Creating workspace...' : 'Launch DispatchPro workspace'}
          </button>
        </form>
      </div>
    </div>
  );
};
