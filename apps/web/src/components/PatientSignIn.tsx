'use client';

import { useEffect, useRef, useState } from 'react';
import { Mail, Smartphone } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { AuthOptions, googleLogin, newClient } from '@/lib/patient-auth';
import { useVerification } from './Verification';
import { PhoneEmail, phoneEmailClient } from './PhoneEmail';

const primary = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50';
const field = 'mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-normal text-slate-900 focus:border-emerald-600 focus:outline-emerald-600';

export function PatientSignIn({ onVerified, booking = false }: {
  onVerified: (token: string) => void;
  booking?: boolean;
}) {
  const [options, setOptions] = useState<AuthOptions>();
  const [attempt, setAttempt] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [hint, setHint] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const client = useRef<ReturnType<typeof newClient> | null>(null);
  const lifecycle = useRef<AbortController | null>(null);
  const verification = useVerification();

  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;
    apiFetch<AuthOptions>('/auth/options', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) })
      .then(data => {
        if (controller.signal.aborted) return;
        setMobile(!data.supabase);
        setOptions(data);
      })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load sign-in options.'); });
    return () => controller.abort();
  }, [attempt]);

  function changeMethod(usePhone: boolean) {
    setMobile(usePhone);
    setAddress('');
    setSent(false);
    setCode('');
    setHint('');
    setError('');
    verification.reset();
  }

  async function submit(google = false) {
    const signal = lifecycle.current?.signal;
    if (!options || busy || !signal || signal.aborted) return;
    setBusy(true);
    setError('');
    const turnstileToken = verification.token;
    let message = 'Sign-in failed. Please try again.';
    try {
      let accessToken: string;
      if (mobile) {
        if (!sent) {
          message = 'Could not send a code. Check your mobile number and try again.';
          const response = await apiFetch<{ devOtpPreview?: string }>('/auth/otp/request', {
            method: 'POST', body: JSON.stringify({ phone: address, turnstileToken, purpose: booking ? 'booking_verify' : 'login' }),
          });
          if (process.env.NODE_ENV === 'development') setHint(response.devOtpPreview || '');
          setSent(true);
          return;
        }
        message = 'Invalid or expired mobile code.';
        const response = await apiFetch<{ accessToken: string }>('/auth/otp/verify', {
          method: 'POST', body: JSON.stringify({ phone: address, otp: code }),
        });
        accessToken = response.accessToken;
      } else {
        if (!options.supabase) return;
        client.current ??= newClient(options.supabase);
        let supabaseToken: string;
        if (google) {
          message = 'Google sign-in failed. Allow pop-ups and try again.';
          supabaseToken = await googleLogin(client.current, signal);
        } else {
          const auth = await client.current;
          if (!sent) {
            message = 'Could not send an email. Check the address or wait a minute and try again.';
            const result = await auth.signInWithOtp({ email: address.trim(), options: { captchaToken: turnstileToken } });
            if (result.error) throw result.error;
            setSent(true);
            return;
          }
          message = 'Invalid or expired email code. Try again or request another code.';
          const result = await auth.verifyOtp({ type: 'email', email: address.trim(), token: code });
          if (!result.data.session) throw result.error;
          supabaseToken = result.data.session.access_token;
        }
        message = 'Could not start your patient session. Please sign in again.';
        const result = await apiFetch<{ accessToken: string }>('/auth/supabase', {
          method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
          body: JSON.stringify({ accessToken: supabaseToken, turnstileToken }),
        });
        accessToken = result.accessToken;
      }
      if (signal.aborted) return;
      localStorage.setItem('adf_patient_token', accessToken);
      onVerified(accessToken);
    } catch {
      if (!signal.aborted) setError(message);
    } finally {
      if (!signal.aborted) {
        setBusy(false);
        verification.reset();
      }
    }
  }

  if (!options) return error ? (
    <div role="alert">{error} <button className="font-semibold text-emerald-800" onClick={() => {
      setError(''); setAttempt(attempt + 1);
    }}>Retry</button></div>
  ) : <p role="status">Loading sign-in options…</p>;
  const phoneAvailable = options.mobile === 'sms' || (options.mobile === 'phone_email' && phoneEmailClient);
  if (!options.supabase && !phoneAvailable) return <p role="alert">Patient sign-in is unavailable.</p>;
  const blocked = busy || (!(mobile && sent) && !verification.token);
  return (
    <div className="space-y-4">
      {!mobile && !sent && <>
        <button type="button" disabled={blocked} onClick={() => submit(true)}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">
          Continue with Google
        </button>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <hr className="flex-1" />or use email<hr className="flex-1" />
        </div>
      </>}
      {mobile && options.mobile === 'phone_email' ? <>
        {verification.widget}
        <PhoneEmail turnstileToken={verification.token} reset={verification.reset} onVerified={onVerified} />
      </> : (
        <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
          {sent ? <>
            <p role="status" className="break-words text-sm text-slate-600">Enter the code sent to <strong>{address}</strong>.</p>
            {hint && <p>Development code: {hint}</p>}
            <label className="block text-sm font-medium">Verification code
              <input required autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{4,10}"
                maxLength={10} value={code} onChange={e => setCode(e.target.value.trim())} className={field} />
            </label>
          </> : (
            <label className="block text-sm font-medium">{mobile ? 'Indian mobile number' : 'Email address'}
              <input required type={mobile ? 'tel' : 'email'} autoComplete={mobile ? 'tel' : 'email'}
                placeholder={mobile ? '10-digit number' : 'you@example.com'} value={address}
                onChange={e => setAddress(e.target.value)} disabled={busy} className={field} />
            </label>
          )}
          {!(mobile && sent) && verification.widget}
          <button type="submit" disabled={blocked} className={primary}>
            {mobile ? <Smartphone size={17} /> : <Mail size={17} />}
            {busy ? 'Please wait…' : sent ? 'Verify and continue' : mobile ? 'Text me a code' : 'Email me a code'}
          </button>
          {sent && <button type="button" disabled={busy} className="text-sm font-semibold text-emerald-800"
            onClick={() => { setSent(false); setCode(''); setError(''); setHint(''); }}>
            Change {mobile ? 'number' : 'email'} or request another code
          </button>}
        </form>
      )}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {options.supabase && phoneAvailable && (
        <button type="button" disabled={busy} onClick={() => changeMethod(!mobile)}
          className="min-h-11 w-full text-sm font-semibold text-emerald-800 hover:underline">
          {mobile ? 'Use Google or email instead' : 'Use a mobile number instead'}
        </button>
      )}
      <p className="text-xs leading-5 text-slate-600">
        {mobile ? 'Use the same number as your previous bookings.' :
          'Use the same account each time to see your bookings. Confirmations go to your verified email.'}
      </p>
    </div>
  );
}
