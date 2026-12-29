import React, { useEffect, useState, useCallback } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatDateTimeShort, KENYAN_INDUSTRIES } from '../shared/types.ts';

interface NotificationRow {
  id: number;
  category: string;
  title: string;
  message: string;
  channel: string;
  deliveryStatus: string;
  isRead: boolean;
  createdAt: string;
}

export const NotificationsModule: React.FC<{ businessId: number }> = ({ businessId }) => {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [integrations, setIntegrations] = useState({ smsConfigured: false, emailConfigured: false, whatsappConfigured: false, mpesaDarajaConfigured: false });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/biz/notifications', {
        headers: { 'x-business-id': String(businessId) },
      });
      if (res.ok) {
        const json = await res.json();
        setItems(json.notifications || []);
        if (json.integrations) setIntegrations(json.integrations);
      }
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const markAllRead = async () => {
    await authFetch('/api/biz/notifications/read-all', {
      method: 'POST',
      headers: { 'x-business-id': String(businessId) },
    });
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1528]">Notifications</h1>
          <p className="text-sm text-slate-600">Operational alerts for assignments, deliveries, payments, and maintenance.</p>
        </div>
        {items.some((i) => !i.isRead) && (
          <button type="button" onClick={markAllRead} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1528] bg-white border border-slate-300 rounded-md cursor-pointer">
            <CheckCheck className="w-3.5 h-3.5" />
            Mark all read
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 grid sm:grid-cols-4 gap-4 text-xs">
        <div>
          <p className="text-slate-500">In-app alerts</p>
          <p className="font-semibold text-emerald-700 mt-1">Active</p>
        </div>
        <div>
          <p className="text-slate-500">SMS gateway</p>
          <p className={`font-semibold mt-1 ${integrations.smsConfigured ? 'text-emerald-700' : 'text-slate-600'}`}>
            {integrations.smsConfigured ? 'Connected' : 'Provider not configured'}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Email (SMTP)</p>
          <p className={`font-semibold mt-1 ${integrations.emailConfigured ? 'text-emerald-700' : 'text-slate-600'}`}>
            {integrations.emailConfigured ? 'Connected' : 'Provider not configured'}
          </p>
        </div>
        <div>
          <p className="text-slate-500">WhatsApp API</p>
          <p className={`font-semibold mt-1 ${integrations.whatsappConfigured ? 'text-emerald-700' : 'text-slate-600'}`}>
            {integrations.whatsappConfigured ? 'Connected' : 'Provider not configured'}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <Bell className="w-6 h-6 mx-auto mb-2 text-slate-400" />
            No notifications yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((n) => (
              <div key={n.id} className={`px-5 py-4 flex items-start justify-between gap-4 ${n.isRead ? 'bg-white' : 'bg-teal-50/40'}`}>
                <div>
                  <p className="text-sm font-semibold text-[#0B1528]">{n.title}</p>
                  <p className="text-sm text-slate-600 mt-0.5">{n.message}</p>
                  <p className="text-xs text-slate-500 mt-1 capitalize">
                    {n.category} · {n.channel.replace('_', ' ')} · {n.deliveryStatus.replace(/_/g, ' ')}
                  </p>
                </div>
                <span className="text-xs text-slate-500 whitespace-nowrap">{formatDateTimeShort(n.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const SettingsModule: React.FC<{ businessId: number; isOwner: boolean; onUpdated: () => void }> = ({
  businessId,
  isOwner,
  onUpdated,
}) => {
  const [form, setForm] = useState({ name: '', industry: KENYAN_INDUSTRIES[0], phone: '', email: '', address: '', city: '', registrationNumber: '' });
  const [members, setMembers] = useState<Array<{ id: number; email: string; fullName: string; role: string }>>([]);
  const [invite, setInvite] = useState({ email: '', fullName: '', role: 'manager' as 'manager' | 'driver' });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await authFetch('/api/biz/settings', {
      headers: { 'x-business-id': String(businessId) },
    });
    if (res.ok) {
      const json = await res.json();
      setForm({
        name: json.business.name,
        industry: json.business.industry,
        phone: json.business.phone,
        email: json.business.email,
        address: json.business.address,
        city: json.business.city,
        registrationNumber: json.business.registrationNumber || '',
      });
      setMembers(json.members || []);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setError('');
    const res = await authFetch('/api/biz/settings', {
      method: 'PATCH',
      headers: { 'x-business-id': String(businessId) },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    if (!res.ok) setError(json.error || 'Could not update settings.');
    else {
      setMsg('Business profile saved.');
      onUpdated();
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setError('');
    const res = await authFetch('/api/biz/team', {
      method: 'POST',
      headers: { 'x-business-id': String(businessId) },
      body: JSON.stringify(invite),
    });
    const json = await res.json();
    if (!res.ok) setError(json.error || 'Could not add team member.');
    else {
      setMsg(json.message);
      setInvite({ email: '', fullName: '', role: 'manager' });
      await load();
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1528]">Business settings &amp; team</h1>
        <p className="text-sm text-slate-600">Manage your company details and assign Operations Managers or Drivers.</p>
      </div>

      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-lg px-4 py-3">{msg}</div>}
      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#0B1528]">Business profile</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Business name</label>
            <input required disabled={!isOwner} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Industry</label>
            <select disabled={!isOwner} value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-50">
              {KENYAN_INDUSTRIES.map((ind) => <option key={ind} value={ind}>{ind}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
            <input required disabled={!isOwner} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input type="email" required disabled={!isOwner} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <input required disabled={!isOwner} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
            <input required disabled={!isOwner} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50" />
          </div>
        </div>
        {isOwner && (
          <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-[#0B1528] rounded-md cursor-pointer">
            Save changes
          </button>
        )}
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#0B1528]">Workspace team members</h2>
        <div className="divide-y divide-slate-100 text-sm">
          {members.map((m) => (
            <div key={m.id} className="py-2.5 flex items-center justify-between">
              <div>
                <p className="font-medium text-[#0B1528]">{m.fullName || m.email}</p>
                <p className="text-xs text-slate-500">{m.email}</p>
              </div>
              <span className="text-xs font-semibold capitalize text-teal-700">{m.role}</span>
            </div>
          ))}
        </div>

        {isOwner && (
          <form onSubmit={handleInvite} className="pt-4 border-t border-slate-200 grid sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
              <input required value={invite.fullName} onChange={(e) => setInvite({ ...invite, fullName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Google email</label>
              <input required type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <select value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value as 'manager' | 'driver' })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="manager">Operations Manager</option>
                <option value="driver">Driver</option>
              </select>
            </div>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-teal-600 rounded-md cursor-pointer">
              Add member
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
