'use client';

import { useEffect, useState } from 'react';
import { LeafletMap } from '@/components/LeafletMap';
import { apiFetch } from '@/lib/api';
import { BarChart3, Check, MapPin, ShieldAlert, Upload, X } from 'lucide-react';

export default function AdminConsolePage() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('admin@aligarhdoctorfinder.in');
  const [password, setPassword] = useState('Password@123');
  const [totpCode, setTotpCode] = useState('');

  const [tab, setTab] = useState<'verify' | 'clinics' | 'reviews' | 'analytics' | 'logs' | 'abuse'>('verify');
  const [doctors, setDoctors] = useState<any[]>([]);
  const [clinics, setClinics] = useState<any[]>([]);
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [reviews, setReviews] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [notifLogs, setNotifLogs] = useState<any[]>([]);
  const [blocked, setBlocked] = useState<any[]>([]);
  const [csvContent, setCsvContent] = useState('');
  const [blockPhone, setBlockPhone] = useState('');
  const [blockReason, setBlockReason] = useState('OTP spam');
  const [message, setMessage] = useState('');

  const loadData = async (authToken: string) => {
    try {
      const [docs, cls, revs, an, audits, nlogs, blks] = await Promise.all([
        apiFetch<any[]>('/admin/doctors', { token: authToken }),
        apiFetch<any[]>('/admin/clinics', { token: authToken }),
        apiFetch<any[]>('/admin/reviews', { token: authToken }),
        apiFetch<any>('/admin/analytics', { token: authToken }).catch(() => null),
        apiFetch<any[]>('/admin/audit-logs', { token: authToken }).catch(() => []),
        apiFetch<any[]>('/admin/notification-logs', { token: authToken }).catch(() => []),
        apiFetch<any[]>('/admin/blocked-numbers', { token: authToken }).catch(() => []),
      ]);
      setDoctors(docs);
      setClinics(cls);
      if (cls[0] && !selectedClinicId) setSelectedClinicId(cls[0].id);
      setReviews(revs);
      setAnalytics(an);
      setAuditLogs(audits);
      setNotifLogs(nlogs);
      setBlocked(blks);
    } catch (err: any) {
      setMessage(err.message || 'Failed to load admin console');
    }
  };

  useEffect(() => {
    const saved = localStorage.getItem('adf_admin_token');
    if (saved) {
      setToken(saved);
      loadData(saved);
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, ...(totpCode ? { totpCode } : {}) }),
      });
      setToken(res.accessToken);
      localStorage.setItem('adf_admin_token', res.accessToken);
      loadData(res.accessToken);
    } catch (err: any) {
      setMessage(err.message || 'Admin login failed');
    }
  };

  const handleVerifyDoctor = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    await apiFetch(`/admin/doctors/${id}/verify`, {
      method: 'POST',
      token,
      body: JSON.stringify({ status, reason: status === 'REJECTED' ? 'Invalid registration proof' : undefined }),
    });
    setMessage(`Doctor ${status}`);
    loadData(token);
  };

  const handleCsvImport = async () => {
    if (!csvContent.trim()) return;
    const res = await apiFetch<{ imported: number }>('/admin/doctors/import-csv', {
      method: 'POST',
      token,
      body: JSON.stringify({ csvContent }),
    });
    setCsvContent('');
    setMessage(`Imported ${res.imported} doctor(s).`);
    loadData(token);
  };

  const handlePinDrag = async (lat: number, lng: number) => {
    if (!selectedClinicId) return;
    await apiFetch(`/admin/clinics/${selectedClinicId}/location`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ lat, lng }),
    });
    setMessage(`Updated clinic coordinates to ${lat}, ${lng}`);
    loadData(token);
  };

  const handleBlockNumber = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/blocked-numbers', {
      method: 'POST',
      token,
      body: JSON.stringify({ phone: blockPhone, reason: blockReason }),
    });
    setBlockPhone('');
    loadData(token);
  };

  if (!token) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <form onSubmit={handleLogin} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
          <h1 className="text-xl font-extrabold text-slate-900">Platform Admin Console</h1>
          {message && <p className="text-xs text-rose-700">{message}</p>}
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-[44px] w-full rounded-xl border px-3 text-sm" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-[44px] w-full rounded-xl border px-3 text-sm" />
          <input type="text" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="2FA TOTP Code (if enabled)" className="min-h-[44px] w-full rounded-xl border px-3 text-sm" />
          <button type="submit" className="min-h-[44px] w-full rounded-xl bg-slate-900 font-bold text-white">Sign In</button>
          <p className="text-xs text-slate-500">Demo: admin@aligarhdoctorfinder.in / Password@123</p>
        </form>
      </div>
    );
  }

  const activeClinic = clinics.find((c) => c.id === selectedClinicId) || clinics[0];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900">Admin Console</h1>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem('adf_admin_token');
            setToken('');
          }}
          className="rounded-xl border px-3 py-2 text-xs font-semibold"
        >
          Logout
        </button>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {message}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'verify', label: 'Doctors & Verify' },
          { id: 'clinics', label: 'Clinics & Pin-Drag' },
          { id: 'reviews', label: 'Review Moderation' },
          { id: 'analytics', label: 'Analytics' },
          { id: 'logs', label: 'Audit & Delivery Logs' },
          { id: 'abuse', label: 'Blocked Numbers' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as any)}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-bold ${
              tab === item.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'verify' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><Upload className="h-4 w-4" /> Bulk CSV Import</h2>
            <textarea
              value={csvContent}
              onChange={(e) => setCsvContent(e.target.value)}
              placeholder="name,email,phone,qualifications,experience_years,specialty_slug,reg_council,reg_number"
              rows={3}
              className="w-full rounded-xl border p-3 text-xs font-mono"
            />
            <button type="button" onClick={handleCsvImport} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white">
              Import CSV
            </button>
          </div>

          <div className="space-y-3">
            {doctors.map((d) => (
              <div key={d.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900">{d.name} ({d.verificationStatus})</p>
                  <p className="text-xs text-slate-600">{d.regCouncil} · {d.regNumber} · Active: {String(d.isActive)}</p>
                  {d.documents?.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-1">
                      {d.documents.map((doc: any) => (
                        <a key={doc.id} href={doc.signedUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-700 underline">
                          {doc.type} (signed URL)
                        </a>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <button onClick={() => handleVerifyDoctor(d.id, 'APPROVED')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"><Check className="h-3.5 w-3.5" /> Approve</button>
                  <button onClick={() => handleVerifyDoctor(d.id, 'REJECTED')} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"><X className="h-3.5 w-3.5" /> Reject</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'clinics' && activeClinic && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><MapPin className="h-4 w-4 text-emerald-600" /> Drag Clinic Map Pin to Set Coordinates</h2>
          <select value={selectedClinicId} onChange={(e) => setSelectedClinicId(e.target.value)} className="min-h-[42px] w-full rounded-xl border px-3 text-sm">
            {clinics.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.lat}, {c.lng})</option>
            ))}
          </select>
          <LeafletMap
            pins={[{ id: activeClinic.id, title: activeClinic.name, lat: activeClinic.lat, lng: activeClinic.lng }]}
            draggable
            onPinDrag={handlePinDrag}
            heightClass="h-80"
          />
        </div>
      )}

      {tab === 'reviews' && (
        <div className="space-y-3">
          {reviews.map((r) => (
            <div key={r.review.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold">{r.doctorName} — {r.review.rating}/5 ({r.review.status})</p>
                <p className="text-xs text-slate-600">{r.review.comment}</p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    await apiFetch(`/admin/reviews/${r.review.id}/moderate`, { method: 'POST', token, body: JSON.stringify({ status: 'APPROVED' }) });
                    loadData(token);
                  }}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                >Approve</button>
                <button
                  onClick={async () => {
                    await apiFetch(`/admin/reviews/${r.review.id}/moderate`, { method: 'POST', token, body: JSON.stringify({ status: 'HIDDEN' }) });
                    loadData(token);
                  }}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
                >Hide</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'analytics' && analytics && (
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Total Bookings</p><p className="text-2xl font-extrabold">{analytics.appointments?.total_appointments ?? 0}</p></div>
          <div className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Completed</p><p className="text-2xl font-extrabold text-emerald-700">{analytics.appointments?.completed ?? 0}</p></div>
          <div className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Active Doctors</p><p className="text-2xl font-extrabold">{analytics.doctors?.active_verified_doctors ?? 0}</p></div>
          <div className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Pending Verification</p><p className="text-2xl font-extrabold text-amber-600">{analytics.doctors?.pending_doctors ?? 0}</p></div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border bg-white p-4 space-y-2">
            <h2 className="font-bold text-sm flex items-center gap-1"><BarChart3 className="h-4 w-4" /> Append-Only Audit Logs ({auditLogs.length})</h2>
            <div className="max-h-96 overflow-y-auto space-y-1.5 text-xs">
              {auditLogs.map((l) => (
                <div key={l.id} className="rounded-lg bg-slate-50 p-2">
                  <strong>{l.action}</strong> · {l.entity}:{l.entityId} · {new Date(l.at).toLocaleString()}
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border bg-white p-4 space-y-2">
            <h2 className="font-bold text-sm">Notification Delivery Logs ({notifLogs.length})</h2>
            <div className="max-h-96 overflow-y-auto space-y-1.5 text-xs">
              {notifLogs.map((n) => (
                <div key={n.id} className="rounded-lg bg-slate-50 p-2">
                  <strong>{n.channel}</strong> ({n.template}) · {n.status}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'abuse' && (
        <div className="rounded-2xl border bg-white p-5 space-y-4">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-rose-600" /> Blocked Numbers</h2>
          <form onSubmit={handleBlockNumber} className="flex flex-wrap gap-2">
            <input value={blockPhone} onChange={(e) => setBlockPhone(e.target.value)} placeholder="Mobile number" required className="min-h-[42px] rounded-xl border px-3 text-sm" />
            <input value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="Reason" required className="min-h-[42px] flex-1 rounded-xl border px-3 text-sm" />
            <button type="submit" className="min-h-[42px] rounded-xl bg-rose-600 px-4 text-xs font-bold text-white">Block</button>
          </form>
          <div className="space-y-2 text-xs">
            {blocked.map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3">
                <span><strong>{b.phone}</strong> — {b.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
