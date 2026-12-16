'use client';

import { useEffect, useState } from 'react';
import { formatIstDisplay } from '@adf/shared';
import { apiFetch } from '@/lib/api';
import { BadgeCheck, Calendar, Clock, Copy, FileUp, Printer, QrCode } from 'lucide-react';

export default function DoctorPortalPage() {
  const [token, setToken] = useState('');
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('doctor1@aligarhdoctorfinder.in');
  const [password, setPassword] = useState('Password@123');

  // Signup fields
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sQuals, setSQuals] = useState('MBBS, MD');
  const [sExp, setSExp] = useState(5);
  const [sRegCouncil, setSRegCouncil] = useState('Uttar Pradesh Medical Council');
  const [sRegNumber, setSRegNumber] = useState('');
  const [specialties, setSpecialties] = useState<Array<{ id: string; nameEn: string }>>([]);
  const [sSpecId, setSSpecId] = useState('');

  const [profileData, setProfileData] = useState<any>(null);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [tab, setTab] = useState<'inbox' | 'schedule' | 'profile' | 'qr'>('inbox');
  const [message, setMessage] = useState('');

  // Editable clinic settings
  const [fee, setFee] = useState(400);
  const [autoAccept, setAutoAccept] = useState(true);
  const [leaveDate, setLeaveDate] = useState('');
  const [leaveStart, setLeaveStart] = useState('09:00');
  const [leaveEnd, setLeaveEnd] = useState('14:00');
  const [leaveReason, setLeaveReason] = useState('Personal leave');

  const loadPortal = async (authToken: string) => {
    try {
      const [prof, appts] = await Promise.all([
        apiFetch<any>('/doctor/profile', { token: authToken }),
        apiFetch<any[]>('/doctor/appointments', { token: authToken }),
      ]);
      setProfileData(prof);
      setAppointments(appts);
      if (prof.clinics?.[0]?.dc) {
        setFee(prof.clinics[0].dc.fee);
        setAutoAccept(prof.clinics[0].dc.autoAccept);
      }
    } catch (err: any) {
      setMessage(err.message || 'Failed to load doctor portal');
    }
  };

  useEffect(() => {
    apiFetch<Array<{ id: string; nameEn: string }>>('/specialties')
      .then((list) => {
        setSpecialties(list);
        if (list[0]) setSSpecId(list[0].id);
      })
      .catch(() => {});

    const saved = localStorage.getItem('adf_doctor_token');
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
      localStorage.setItem('adf_doctor_token', res.accessToken);
      loadPortal(res.accessToken);
    } catch (err: any) {
      setMessage(err.message || 'Login failed');
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      const res = await apiFetch<{ accessToken: string }>('/doctor/signup', {
        method: 'POST',
        body: JSON.stringify({
          name: sName,
          email,
          phone: sPhone,
          password,
          qualifications: sQuals.split(',').map((s) => s.trim()),
          experienceYears: Number(sExp),
          specialtyIds: [sSpecId],
          regCouncil: sRegCouncil,
          regNumber: sRegNumber,
        }),
      });
      setToken(res.accessToken);
      localStorage.setItem('adf_doctor_token', res.accessToken);
      loadPortal(res.accessToken);
    } catch (err: any) {
      setMessage(err.message || 'Signup failed');
    }
  };

  const handleStatusUpdate = async (appointmentId: string, status: string) => {
    await apiFetch(`/appointments/${appointmentId}/status`, {
      method: 'POST',
      token,
      body: JSON.stringify({ status }),
    });
    loadPortal(token);
  };

  const handleSaveSettings = async () => {
    const dcId = profileData?.clinics?.[0]?.dc?.id;
    if (!dcId) return;
    await apiFetch('/doctor/clinic-settings', {
      method: 'PUT',
      token,
      body: JSON.stringify({
        doctorClinicId: dcId,
        fee: Number(fee),
        slotMinutes: 15,
        bufferMinutes: 5,
        maxPerDay: 30,
        advanceDays: 14,
        minNoticeMinutes: 30,
        autoAccept,
      }),
    });
    setMessage('Settings saved.');
    loadPortal(token);
  };

  const handleAddLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const dcId = profileData?.clinics?.[0]?.dc?.id;
    if (!dcId || !leaveDate) return;
    const res = await apiFetch<{ cancelledAffectedCount: number }>('/doctor/leaves', {
      method: 'POST',
      token,
      body: JSON.stringify({
        doctorClinicId: dcId,
        date: leaveDate,
        type: 'block',
        startTime: leaveStart,
        endTime: leaveEnd,
        reason: leaveReason,
        autoCancelAffected: true,
      }),
    });
    setMessage(`Leave added. ${res.cancelledAffectedCount} affected booking(s) notified & cancelled.`);
    loadPortal(token);
  };

  const handleDocUploadRequest = async (type: string) => {
    const res = await apiFetch<{ uploadUrl: string; key: string }>('/doctor/verification-docs/upload-url', {
      method: 'POST',
      token,
      body: JSON.stringify({ type, contentType: 'application/pdf' }),
    });
    setMessage(`Private upload record created (${res.key}). Signed URL ready.`);
    loadPortal(token);
  };

  if (!token) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex-1 rounded-xl py-2 text-sm font-bold ${mode === 'login' ? 'bg-emerald-600 text-white' : 'bg-slate-100'}`}
            >
              Doctor Login
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`flex-1 rounded-xl py-2 text-sm font-bold ${mode === 'signup' ? 'bg-emerald-600 text-white' : 'bg-slate-100'}`}
            >
              New Doctor Signup
            </button>
          </div>

          {message && <p className="text-xs text-rose-700">{message}</p>}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-3">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Doctor email"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
              <button type="submit" className="min-h-[44px] w-full rounded-xl bg-emerald-600 font-bold text-white">
                Sign In
              </button>
              <p className="text-xs text-slate-500">Demo: doctor1@aligarhdoctorfinder.in / Password@123</p>
            </form>
          ) : (
            <form onSubmit={handleSignup} className="space-y-2.5">
              <input value={sName} onChange={(e) => setSName(e.target.value)} placeholder="Dr. Full Name" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Email" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
              <input value={sPhone} onChange={(e) => setSPhone(e.target.value)} placeholder="Mobile (10 digits)" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
              <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="Password (min 8 chars)" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
              <input value={sQuals} onChange={(e) => setSQuals(e.target.value)} placeholder="Qualifications (comma separated)" className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
              <input value={sExp} onChange={(e) => setSExp(Number(e.target.value))} type="number" placeholder="Experience years" className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
              <select value={sSpecId} onChange={(e) => setSSpecId(e.target.value)} className="min-h-[42px] w-full rounded-xl border px-3 text-sm">
                {specialties.map((s) => (
                  <option key={s.id} value={s.id}>{s.nameEn}</option>
                ))}
              </select>
              <input value={sRegCouncil} onChange={(e) => setSRegCouncil(e.target.value)} placeholder="Medical Council" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
              <input value={sRegNumber} onChange={(e) => setSRegNumber(e.target.value)} placeholder="Registration Number" required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
              <button type="submit" className="min-h-[44px] w-full rounded-xl bg-emerald-600 font-bold text-white">
                Register Doctor Account
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const doc = profileData?.doctor;
  const bookingUrl =
    typeof window !== 'undefined' && doc
      ? `${window.location.origin}/en/doctor/${doc.slug}`
      : '';

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{doc?.name || 'Doctor Portal'}</h1>
          <div className="flex items-center gap-2 mt-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
              <BadgeCheck className="h-3.5 w-3.5" /> Verification: {doc?.verificationStatus}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem('adf_doctor_token');
            setToken('');
          }}
          className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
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
        {(['inbox', 'schedule', 'profile', 'qr'] as const).map((tKey) => (
          <button
            key={tKey}
            type="button"
            onClick={() => setTab(tKey)}
            className={`min-h-[42px] rounded-xl px-4 text-sm font-semibold capitalize ${
              tab === tKey ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            {tKey === 'qr' ? 'Share Link & QR' : tKey}
          </button>
        ))}
      </div>

      {tab === 'inbox' && (
        <div className="space-y-3">
          {appointments.map((row) => (
            <div key={row.appointment.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="font-bold text-slate-900">{row.patientName || 'Patient'}</p>
                <p className="text-xs text-slate-600">
                  {row.clinicName} · {formatIstDisplay(new Date(row.appointment.slotStartUtc), 'en')} IST
                </p>
                <span className="mt-1 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold">
                  {row.appointment.status}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {row.appointment.status === 'PENDING_DOCTOR_ACCEPT' && (
                  <>
                    <button onClick={() => handleStatusUpdate(row.appointment.id, 'CONFIRMED')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Accept</button>
                    <button onClick={() => handleStatusUpdate(row.appointment.id, 'CANCELLED_BY_DOCTOR')} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">Decline</button>
                  </>
                )}
                {row.appointment.status === 'CONFIRMED' && (
                  <>
                    <button onClick={() => handleStatusUpdate(row.appointment.id, 'CHECKED_IN')} className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white">Check In</button>
                    <button onClick={() => handleStatusUpdate(row.appointment.id, 'NO_SHOW')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold">No Show</button>
                  </>
                )}
                {row.appointment.status === 'CHECKED_IN' && (
                  <button onClick={() => handleStatusUpdate(row.appointment.id, 'IN_CONSULTATION')} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white">Start Consult</button>
                )}
                {['CHECKED_IN', 'IN_CONSULTATION'].includes(row.appointment.status) && (
                  <button onClick={() => handleStatusUpdate(row.appointment.id, 'COMPLETED')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Complete Visit</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'schedule' && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><Clock className="h-4 w-4 text-emerald-600" /> Fees & Auto-Accept</h2>
            <div className="space-y-3">
              <label className="block text-xs font-semibold">Consultation Fee (₹)
                <input type="number" value={fee} onChange={(e) => setFee(Number(e.target.value))} className="mt-1 min-h-[42px] w-full rounded-xl border px-3 text-sm" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={autoAccept} onChange={(e) => setAutoAccept(e.target.checked)} />
                Auto-accept patient bookings (instant confirmation)
              </label>
              <button type="button" onClick={handleSaveSettings} className="min-h-[42px] rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white">
                Save Settings
              </button>
            </div>
          </div>

          <form onSubmit={handleAddLeave} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><Calendar className="h-4 w-4 text-rose-600" /> Block Leave / Holiday</h2>
            <input type="date" value={leaveDate} onChange={(e) => setLeaveDate(e.target.value)} required className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <input type="time" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} className="min-h-[42px] rounded-xl border px-3 text-sm" />
              <input type="time" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} className="min-h-[42px] rounded-xl border px-3 text-sm" />
            </div>
            <input type="text" value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} placeholder="Reason" className="min-h-[42px] w-full rounded-xl border px-3 text-sm" />
            <button type="submit" className="min-h-[42px] w-full rounded-xl bg-rose-600 text-sm font-bold text-white">
              Block Time & Notify Patients
            </button>
          </form>
        </div>
      )}

      {tab === 'profile' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><FileUp className="h-4 w-4 text-emerald-600" /> Verification Documents (Private S3 Signed Upload)</h2>
          <div className="flex flex-wrap gap-2">
            {['medical_registration', 'degree_certificate', 'government_id'].map((docType) => (
              <button
                key={docType}
                type="button"
                onClick={() => handleDocUploadRequest(docType)}
                className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50"
              >
                Upload {docType.replace('_', ' ')}
              </button>
            ))}
          </div>
          <div className="space-y-1 text-xs text-slate-600">
            {(profileData?.verificationDocuments || []).map((d: any) => (
              <div key={d.id} className="rounded-lg bg-slate-50 p-2">
                {d.type} — Status: <strong>{d.status}</strong> ({d.fileKey})
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'qr' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-w-md">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><QrCode className="h-5 w-5 text-emerald-600" /> Shareable Clinic Desk Booking Link</h2>
          <p className="text-xs text-slate-600 break-all rounded-xl bg-slate-50 p-3">{bookingUrl}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(bookingUrl);
                setMessage('Booking link copied!');
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white"
            >
              <Copy className="h-4 w-4" /> Copy Link
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 px-4 text-xs font-bold"
            >
              <Printer className="h-4 w-4" /> Print Desk Card
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
