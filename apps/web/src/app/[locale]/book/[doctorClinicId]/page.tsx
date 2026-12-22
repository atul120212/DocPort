'use client';

import { use, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { buildAppointmentIcs, CURRENT_PRIVACY_VERSION, GeneratedSlot } from '@adf/shared';
import { Link } from '@/i18n/routing';
import { SlotPicker } from '@/components/SlotPicker';
import { useVerification } from '@/components/Verification';
import { PhoneEmail, phoneEmailClient } from '@/components/PhoneEmail';
import { apiFetch, isPreview } from '@/lib/api';
import { CheckCircle2, Clock, Download, Navigation, ShieldCheck } from 'lucide-react';

export default function BookAppointmentPage({
  params,
}: {
  params: Promise<{ locale: string; doctorClinicId: string }>;
}) {
  const { doctorClinicId } = use(params);
  const sp = useSearchParams();
  const slug = sp.get('slug') || '';
  const preselectedStart = sp.get('slotStartUtc') || '';
  const t = useTranslations('booking');

  const [doctor, setDoctor] = useState<any>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedSlot, setSelectedSlot] = useState<GeneratedSlot | null>(null);
  const [holdId, setHoldId] = useState('');
  const [holdToken, setHoldToken] = useState('');
  const [holdExpiresAt, setHoldExpiresAt] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(600);

  // Auth / OTP + Patient Details
  const [accessToken, setAccessToken] = useState('');
  const verification = useVerification();
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [patientName, setPatientName] = useState('');
  const [relation, setRelation] = useState<'self' | 'spouse' | 'child' | 'parent' | 'other'>('self');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('male');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [confirmedAppt, setConfirmedAppt] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isPreview) return;
    const saved = localStorage.getItem('adf_patient_token');
    if (saved) setAccessToken(saved);
    const controller = new AbortController();
    setDoctor(null);
    if (!slug) { setError('Choose a doctor from the directory first.'); return; }
    apiFetch<any>(`/doctors/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then(data => {
        if (!data.clinics?.some((c: any) => c.doctorClinicId === doctorClinicId)) {
          setError('This clinic is unavailable for the selected doctor.');
          return;
        }
        setDoctor(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load this doctor. Please try again.');
      });
    return () => controller.abort();
  }, [slug, doctorClinicId]);

  useEffect(() => {
    if (!holdExpiresAt) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.floor((new Date(holdExpiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(left);
    }, 1000);
    return () => clearInterval(timer);
  }, [holdExpiresAt]);

  const binding =
    doctor?.clinics?.find((c: any) => c.doctorClinicId === doctorClinicId);
  const effectiveDcId = binding?.doctorClinicId || doctorClinicId;

  const handleHoldSlot = async (slotToHold?: GeneratedSlot) => {
    const target = slotToHold || selectedSlot;
    if (!target || !binding || !verification.token) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{
        appointment: { id: string };
        holdToken: string;
        holdExpiresAt: string;
      }>('/appointments/hold', {
        method: 'POST',
        token: accessToken || undefined,
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          doctorClinicId: effectiveDcId,
          slotStartUtc: target.startUtc,
          turnstileToken: verification.token,
          source: 'web',
        }),
      });
      setHoldId(res.appointment.id);
      setHoldToken(res.holdToken);
      setHoldExpiresAt(res.holdExpiresAt);
      setStep(2);
    } catch (err: any) {
      setError(err.message || 'Could not hold slot');
    } finally {
      verification.reset();
      setBusy(false);
    }
  };

  useEffect(() => {
    if (preselectedStart && Number.isFinite(Date.parse(preselectedStart)) && !selectedSlot) {
      setSelectedSlot({
        startUtc: preselectedStart,
        endUtc: new Date(new Date(preselectedStart).getTime() + 15 * 60000).toISOString(),
        dateIst: preselectedStart.slice(0, 10),
        startIst: new Date(preselectedStart).toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }),
        endIst: '',
        available: true,
      });
    }
  }, [preselectedStart, selectedSlot]);

  const handleSendOtp = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ devOtpPreview?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({
          phone,
          turnstileToken: verification.token,
          purpose: 'booking_verify',
        }),
      });
      setOtpSent(true);
      if (process.env.NODE_ENV === 'development' && res.devOtpPreview) setDevOtpHint(res.devOtpPreview);
    } catch (err: any) {
      setError(err.message || 'Failed to send OTP');
    } finally {
      verification.reset();
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone, otp, name: patientName || 'Patient' }),
      });
      setAccessToken(res.accessToken);
      localStorage.setItem('adf_patient_token', res.accessToken);
    } catch (err: any) {
      setError(err.message || 'Invalid OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBooking = async () => {
    if (!consentAccepted) {
      setError('Please accept DPDP consent to continue');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<any>(`/appointments/${holdId}/confirm`, {
        method: 'POST',
        token: accessToken,
        headers: { 'Idempotency-Key': `confirm-${holdId}` },
        body: JSON.stringify({
          holdToken,
          patientDetails: {
            name: patientName || 'Patient',
            gender,
            relation,
          },
          consentAccepted: true,
          consentVersion: CURRENT_PRIVACY_VERSION,
        }),
      });
      setConfirmedAppt(res);
      setStep(3);
    } catch (err: any) {
      setError(err.message || 'Failed to confirm booking');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadIcs = () => {
    if (!selectedSlot || !binding) return;
    const ics = buildAppointmentIcs({
      id: confirmedAppt?.id || 'booking',
      doctorName: doctor?.name || 'Doctor',
      clinicName: binding.clinic.name,
      clinicAddress: binding.clinic.address,
      patientName: patientName || 'Patient',
      startUtc: new Date(selectedSlot.startUtc),
      endUtc: new Date(selectedSlot.endUtc),
      lat: binding.clinic.lat,
      lng: binding.clinic.lng,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `appointment-${slug}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isPreview) return <p className="p-8 text-center">Booking is disabled for sample profiles.</p>;

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
      {/* Progress Steps */}
      <div className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
        <div className={`rounded-xl p-2.5 ${step >= 1 ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'}`}>
          {t('step1')}
        </div>
        <div className={`rounded-xl p-2.5 ${step >= 2 ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'}`}>
          {t('step2')}
        </div>
        <div className={`rounded-xl p-2.5 ${step >= 3 ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'}`}>
          {t('step3')}
        </div>
      </div>

      {doctor && binding && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between">
          <div>
            <p className="font-bold text-slate-900">{doctor.name}</p>
            <p className="text-xs text-slate-600">{binding.clinic.name} · {binding.clinic.address}</p>
          </div>
          <p className="text-lg font-extrabold text-emerald-700">₹{binding.fee}</p>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Step 1: Slot Selection */}
      {step === 1 && binding && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h1 className="text-lg font-bold text-slate-900">Choose Your Appointment Slot</h1>
          <SlotPicker
            doctorId={doctor?.id || effectiveDcId}
            doctorClinicId={effectiveDcId}
            selectedStartUtc={selectedSlot?.startUtc}
            onSelectSlot={(s) => setSelectedSlot(s)}
          />
          {verification.widget}
          <button
            type="button"
            disabled={!selectedSlot || busy || !verification.token}
            onClick={() => handleHoldSlot()}
            className="min-h-[48px] w-full rounded-xl bg-emerald-600 font-bold text-white disabled:opacity-50"
          >
            {busy
              ? 'Locking slot...'
              : selectedSlot
                ? `Hold ${selectedSlot.dateIst} at ${selectedSlot.startIst} & Continue`
                : 'Select a slot to continue'}
          </button>
        </div>
      )}

      {/* Step 2: OTP + Patient + DPDP Consent */}
      {step === 2 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5">
          <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-semibold text-amber-900">
            <Clock className="h-4 w-4 shrink-0" />
            <span>
              Slot held for {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')} min
            </span>
          </div>

          {!accessToken && (
            <div className="space-y-3 border-b border-slate-200 pb-4">
              <h2 className="font-bold text-slate-900">Mobile Verification (OTP)</h2>
              {verification.widget}
              {phoneEmailClient ? (
                <PhoneEmail turnstileToken={verification.token} reset={verification.reset}
                  name={patientName.trim().length >= 2 ? patientName.trim() : undefined}
                  onVerified={setAccessToken} />
              ) : <>
              <div className="flex gap-2">
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile (e.g. 9876543210)"
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 text-sm"
                />
                <button
                  type="button"
                  disabled={busy || !verification.token}
                  onClick={handleSendOtp}
                  className="min-h-[44px] rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white"
                >
                  {t('sendOtp')}
                </button>
              </div>

              {otpSent && (
                <div className="space-y-2">
                  {devOtpHint && (
                    <p className="text-xs font-semibold text-emerald-700">
                      Dev OTP Preview: {devOtpHint}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      placeholder="Enter 6-digit OTP"
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleVerifyOtp}
                      className="min-h-[44px] rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white"
                    >
                      {t('verifyOtp')}
                    </button>
                  </div>
                </div>
              )}
              </>}
            </div>
          )}

          <div className="space-y-3">
            <h2 className="font-bold text-slate-900">Patient Details</h2>
            <input
              type="text"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder="Patient full name"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={relation}
                onChange={(e) => setRelation(e.target.value as any)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              >
                <option value="self">Booking for Self</option>
                <option value="parent">Parent</option>
                <option value="spouse">Spouse</option>
                <option value="child">Child</option>
                <option value="other">Other Family</option>
              </select>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as any)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              <span>{t('consentText')}</span>
            </label>

            <button
              type="button"
              disabled={!accessToken || !consentAccepted || busy}
              onClick={handleConfirmBooking}
              className="min-h-[48px] w-full rounded-xl bg-emerald-600 font-bold text-white disabled:opacity-50"
            >
              {busy ? 'Confirming...' : t('confirmBooking')}
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Confirmation */}
      {step === 3 && confirmedAppt && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-6 text-center space-y-4">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="text-2xl font-extrabold text-slate-900">
            {confirmedAppt.status === 'PENDING_DOCTOR_ACCEPT'
              ? 'Booking Request Sent'
              : 'Appointment Confirmed!'}
          </h1>
          <p className="text-sm text-slate-600">
            Status: <strong>{confirmedAppt.status}</strong> · {selectedSlot?.dateIst} at {selectedSlot?.startIst} IST
          </p>
          <p className="inline-flex items-center gap-1 text-xs text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full">
            <ShieldCheck className="h-3.5 w-3.5" /> Pay consultation fee (₹{binding?.fee}) directly at the clinic
          </p>

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleDownloadIcs}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800"
            >
              <Download className="h-4 w-4" />
              {t('downloadIcs')}
            </button>
            {binding && (
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${binding.clinic.lat},${binding.clinic.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800"
              >
                <Navigation className="h-4 w-4" />
                Get Directions
              </a>
            )}
            <Link
              href="/bookings"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white"
            >
              {t('manageBooking')}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
