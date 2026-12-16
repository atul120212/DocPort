'use client';

import { useEffect, useState } from 'react';
import { formatIstDisplay, istDateTimeToUtc, toIstDateString } from '@adf/shared';
import { apiFetch } from '@/lib/api';
import { Building2, CalendarPlus, Users } from 'lucide-react';

export default function ClinicPortalPage() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('clinic1@aligarhdoctorfinder.in');
  const [password, setPassword] = useState('Password@123');
  const [overview, setOverview] = useState<any>(null);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [message, setMessage] = useState('');

  // Walk-in booking form
  const [dcId, setDcId] = useState('');
  const [dateIst, setDateIst] = useState(toIstDateString(new Date()));
  const [timeIst, setTimeIst] = useState('11:30');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [source, setSource] = useState<'walkin' | 'phone'>('walkin');

  // Staff form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('Password@123');
  const [staffRole, setStaffRole] = useState<'receptionist' | 'admin'>('receptionist');

  const loadPortal = async (authToken: string) => {
    try {
      const [ov, appts] = await Promise.all([
        apiFetch<any>('/clinic/overview', { token: authToken }),
        apiFetch<any[]>('/clinic/appointments', { token: authToken }),
      ]);
      setOverview(ov);
      setAppointments(appts);
      if (ov.bindings?.[0]?.dc?.id && !dcId) {
        setDcId(ov.bindings[0].dc.id);
      }
    } catch (err: any) {
      setMessage(err.message || 'Could not load clinic portal');
    }
  };

  useEffect(() => {
    const saved = localStorage.getItem('adf_clinic_token');
    if (saved) {
      setToken(saved);
      loadPortal(saved);
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(res.accessToken);
      localStorage.setItem('adf_clinic_token', res.accessToken);
      loadPortal(res.accessToken);
    } catch (err: any) {
      setMessage(err.message || 'Login failed');
    }
  };

  const handleWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      const slotStartUtc = istDateTimeToUtc(dateIst, timeIst).toISOString();
      await apiFetch('/clinic/appointments', {
        method: 'POST',
        token,
        body: JSON.stringify({
          doctorClinicId: dcId,
          slotStartUtc,
          patientName,
          patientPhone,
          source,
        }),
      });
      setPatientName('');
      setPatientPhone('');
      setMessage('Walk-in / phone appointment confirmed!');
      loadPortal(token);
    } catch (err: any) {
      setMessage(err.message || 'Failed to create walk-in booking');
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      await apiFetch('/clinic/staff', {
        method: 'POST',
        token,
        body: JSON.stringify({
          name: staffName,
          email: staffEmail,
          password: staffPassword,
          role: staffRole,
        }),
      });
      setStaffName('');
      setStaffEmail('');
      setMessage('Staff member added.');
      loadPortal(token);
    } catch (err: any) {
      setMessage(err.message || 'Failed to add staff');
    }
  };

  if (!token) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <form onSubmit={handleLogin} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
          <h1 className="text-xl font-extrabold text-slate-900">Clinic & Receptionist Desk</h1>
          {message && <p className="text-xs text-rose-700">{message}</p>}
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-[44px] w-full rounded-xl border px-3 text-sm" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-[44px] w-full rounded-xl border px-3 text-sm" />
          <button type="submit" className="min-h-[44px] w-full rounded-xl bg-emerald-600 font-bold text-white">Sign In</button>
          <p className="text-xs text-slate-500">Demo: clinic1@aligarhdoctorfinder.in or desk1@aligarhdoctorfinder.in / Password@123</p>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <Building2 className="h-6 w-6 text-emerald-600" />
          {overview?.clinics?.[0]?.name || 'Clinic Desk'}
        </h1>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem('adf_clinic_token');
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

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Fast Walk-In / Phone Booking */}
        <form onSubmit={handleWalkIn} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-emerald-600" /> Walk-in / Phone Booking
          </h2>
          <select value={dcId} onChange={(e) => setDcId(e.target.value)} className="min-h-[42px] w-full rounded-xl border px-3 text-sm">
            {(overview?.bindings || []).map((b: any) => (
              <option key={b.dc.id} value={b.dc.id}>
                {b.doctorName} — {b.clinicName} (₹{b.dc.fee})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input type="date" value={dateIst} onChange={(e) => setDateIst(e.target.value)} className="min-h-[42px] rounded-xl border px-2 text-xs" />
            <input type="time" value={timeIst} onChange={(e) => setTimeIst(e.target.value)} className="min-h-[42px] rounded-xl border px-2 text-xs" />
            <select value={source} onChange={(e) => setSource(e.target.value as any)} className="min-h-[42px] rounded-xl border px-2 text-xs">
              <option value="walkin">Walk-in</option>
              <option value="phone">Phone</option>
            </select>
          </div>
          <input value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="Patient Name" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
          <input value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)} placeholder="Patient Mobile (10 digits)" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
          <button type="submit" className="min-h-[44px] w-full rounded-xl bg-emerald-600 font-bold text-white">
            Confirm Walk-In Appointment
          </button>
        </form>

        {/* Staff Management */}
        <form onSubmit={handleAddStaff} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600" /> Clinic Staff ({(overview?.staff || []).length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {(overview?.staff || []).map((s: any) => (
              <span key={s.membership.id} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium">
                {s.name} ({s.membership.role})
              </span>
            ))}
          </div>
          <input value={staffName} onChange={(e) => setStaffName(e.target.value)} placeholder="Staff Name" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
          <input value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} type="email" placeholder="Staff Email" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <input value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} type="password" placeholder="Password" required className="min-h-[42px] rounded-xl border px-3 text-sm" />
            <select value={staffRole} onChange={(e) => setStaffRole(e.target.value as any)} className="min-h-[42px] rounded-xl border px-3 text-sm">
              <option value="receptionist">Receptionist</option>
              <option value="admin">Clinic Admin</option>
            </select>
          </div>
          <button type="submit" className="min-h-[44px] w-full rounded-xl bg-slate-900 font-bold text-white">
            Add Staff Account
          </button>
        </form>
      </div>

      {/* Clinic Appointments (RLS Org-Scoped) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="font-bold text-slate-900">Org-Scoped Clinic Appointments ({appointments.length})</h2>
        <div className="space-y-2">
          {appointments.map((row) => (
            <div key={row.appointment.id} className="flex flex-wrap items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm">
              <div>
                <strong>{row.patientName || 'Patient'}</strong> · {row.doctorName}
                <span className="ml-2 text-xs text-slate-500">
                  {formatIstDisplay(new Date(row.appointment.slotStartUtc), 'en')} ({row.appointment.source})
                </span>
              </div>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold border">{row.appointment.status}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
