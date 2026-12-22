'use client';

import { useEffect, useState } from 'react';
import { formatIstDisplay } from '@adf/shared';
import { useVerification } from '@/components/Verification';
import { PhoneEmail, phoneEmailClient } from '@/components/PhoneEmail';
import { apiFetch, isPreview } from '@/lib/api';
import { Calendar, Download, Shield, Star, Trash2, Users } from 'lucide-react';

export default function PatientBookingsPage() {
  const [token, setToken] = useState('');
  const verification = useVerification();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devOtp, setDevOtp] = useState('');

  const [appointments, setAppointments] = useState<any[]>([]);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRel, setNewMemberRel] = useState('parent');

  const [reviewTarget, setReviewTarget] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [message, setMessage] = useState('');

  const loadAccount = async (authToken: string) => {
    try {
      const [appts, profs] = await Promise.all([
        apiFetch<any[]>('/me/appointments', { token: authToken }),
        apiFetch<any[]>('/me/profiles', { token: authToken }),
      ]);
      setAppointments(appts);
      setProfiles(profs);
    } catch (err: any) {
      setMessage(err.message || 'Could not load bookings');
    }
  };

  useEffect(() => {
    if (isPreview) return;
    const saved = localStorage.getItem('adf_patient_token');
    if (saved) {
      setToken(saved);
      loadAccount(saved);
    }
  }, []);

  const requestOtp = async () => {
    setMessage('');
    const res = await apiFetch<{ devOtpPreview?: string }>('/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone, turnstileToken: verification.token, purpose: 'login' }),
    });
    setOtpSent(true);
    if (process.env.NODE_ENV === 'development' && res.devOtpPreview) setDevOtp(res.devOtpPreview);
  };

  const verifyOtp = async () => {
    setMessage('');
    const res = await apiFetch<{ accessToken: string }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    });
    setToken(res.accessToken);
    localStorage.setItem('adf_patient_token', res.accessToken);
    loadAccount(res.accessToken);
  };

  const handleCancel = async (id: string) => {
    try {
      await apiFetch(`/appointments/${id}/cancel`, {
        method: 'POST',
        token,
        body: JSON.stringify({ reason: 'Patient requested cancellation' }),
      });
      setMessage('Appointment cancelled.');
      loadAccount(token);
    } catch (err: any) {
      setMessage(err.message);
    }
  };

  const handleAddFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    await apiFetch('/me/profiles', {
      method: 'POST',
      token,
      body: JSON.stringify({ name: newMemberName.trim(), relation: newMemberRel }),
    });
    setNewMemberName('');
    loadAccount(token);
  };

  const handleSubmitReview = async (appointmentId: string) => {
    try {
      await apiFetch('/reviews', {
        method: 'POST',
        token,
        body: JSON.stringify({ appointmentId, rating: reviewRating, comment: reviewComment }),
      });
      setReviewTarget(null);
      setReviewComment('');
      setMessage('Review published. Thank you!');
    } catch (err: any) {
      setMessage(err.message);
    }
  };

  const handleExportData = async () => {
    const data = await apiFetch<any>('/me/export', { token });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'my-aligarh-doctor-finder-data.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = async () => {
    if (!confirm('Delete your personal data under DPDP Act? This cannot be undone.')) return;
    await apiFetch('/me/account', { method: 'DELETE', token });
    localStorage.removeItem('adf_patient_token');
    setToken('');
    setAppointments([]);
    setProfiles([]);
    setMessage('Your personal data has been erased.');
  };

  if (isPreview) return <p className="p-8 text-center">Sign-in is disabled in preview.</p>;

  if (!token) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
          <h1 className="text-xl font-extrabold text-slate-900">Patient Login & My Bookings</h1>
          <p className="text-sm text-slate-600">
            Verify your mobile number via OTP to view, reschedule, cancel appointments, or manage DPDP privacy.
          </p>
          {message && <p className="text-xs text-rose-700">{message}</p>}
          {phoneEmailClient ? <>
            {verification.widget}
            <PhoneEmail turnstileToken={verification.token} reset={verification.reset}
              onVerified={(access) => { setToken(access); void loadAccount(access); }} />
          </> : <>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="10-digit mobile number"
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
          />
          {verification.widget}
          <button
            type="button"
            disabled={!verification.token}
            onClick={() => requestOtp().catch(() => setMessage('Could not send OTP. Try again.')).finally(verification.reset)}
            className="min-h-[44px] w-full rounded-xl bg-emerald-600 font-semibold text-white"
          >
            Send OTP
          </button>

          {otpSent && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              {devOtp && <p className="text-xs font-semibold text-emerald-700">Dev OTP: {devOtp}</p>}
              <input
                type="text"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="6-digit OTP"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
              <button
                type="button"
                onClick={() => verifyOtp().catch(() => setMessage('Could not verify OTP. Try again.'))}
                className="min-h-[44px] w-full rounded-xl bg-slate-900 font-semibold text-white"
              >
                Verify OTP
              </button>
            </div>
          )}
          </>}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900">My Appointments & Privacy Center</h1>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem('adf_patient_token');
            setToken('');
          }}
          className="text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          Logout
        </button>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {message}
        </div>
      )}

      {/* Bookings */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Calendar className="h-5 w-5 text-emerald-600" /> Appointments ({appointments.length})
        </h2>
        {appointments.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No appointments found yet.
          </p>
        ) : (
          <div className="space-y-3">
            {appointments.map((row) => (
              <div key={row.appointment.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">{row.doctorName}</p>
                    <p className="text-xs text-slate-600">
                      {row.clinicName} · Patient: {row.patientName || 'Self'}
                    </p>
                    <p className="text-xs font-semibold text-emerald-700 mt-1">
                      {formatIstDisplay(new Date(row.appointment.slotStartUtc), 'en')} IST
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-800">
                    {row.appointment.status}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {['CONFIRMED', 'PENDING_DOCTOR_ACCEPT'].includes(row.appointment.status) && (
                    <button
                      type="button"
                      onClick={() => handleCancel(row.appointment.id)}
                      className="min-h-[38px] rounded-xl border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      Cancel Appointment
                    </button>
                  )}
                  {row.appointment.status === 'COMPLETED' && (
                    <button
                      type="button"
                      onClick={() => setReviewTarget(row.appointment.id)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-900"
                    >
                      <Star className="h-3.5 w-3.5" /> Write Review
                    </button>
                  )}
                </div>

                {reviewTarget === row.appointment.id && (
                  <div className="rounded-xl bg-slate-50 p-3 space-y-2">
                    <select
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} Stars
                        </option>
                      ))}
                    </select>
                    <textarea
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share your experience..."
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleSubmitReview(row.appointment.id)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Submit Review
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Family Members */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Users className="h-5 w-5 text-emerald-600" /> Family Profiles
        </h2>
        <div className="flex flex-wrap gap-2">
          {profiles.map((p) => (
            <span key={p.id} className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800">
              {p.name} ({p.relation})
            </span>
          ))}
        </div>
        <form onSubmit={handleAddFamily} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={newMemberName}
            onChange={(e) => setNewMemberName(e.target.value)}
            placeholder="Family member name"
            className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-3 text-sm"
          />
          <select
            value={newMemberRel}
            onChange={(e) => setNewMemberRel(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
          >
            <option value="parent">Parent</option>
            <option value="spouse">Spouse</option>
            <option value="child">Child</option>
            <option value="other">Other</option>
          </select>
          <button type="submit" className="min-h-[42px] rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white">
            Add Member
          </button>
        </form>
      </section>

      {/* DPDP Privacy Center */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Shield className="h-5 w-5 text-emerald-600" /> Your DPDP Act Rights
        </h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportData}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800"
          >
            <Download className="h-4 w-4" /> Export My Data (JSON)
          </button>
          <button
            type="button"
            onClick={handleDeleteAccount}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-800"
          >
            <Trash2 className="h-4 w-4" /> Delete My Data
          </button>
        </div>
      </section>
    </div>
  );
}
