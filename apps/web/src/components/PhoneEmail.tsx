'use client';

import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';

export const phoneEmailClient = process.env.NEXT_PUBLIC_PHONE_EMAIL_CLIENT_ID?.trim();

export function PhoneEmail({ turnstileToken, reset, onVerified, name }: {
  turnstileToken: string;
  reset: () => void;
  onVerified: (token: string) => void;
  name?: string;
}) {
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const cleanup = useRef<() => void>(() => {});
  useEffect(() => () => cleanup.current(), []);

  function start() {
    if (!turnstileToken || !phoneEmailClient || waiting) return;
    setError('');
    const url = new URL('https://www.phone.email/auth/log-in');
    url.searchParams.set('client_id', phoneEmailClient);
    // Avoid sending doctor, slot or patient information to the popup.
    url.searchParams.set('redirect_url', window.location.origin + '/');
    const popup = window.open(url.href, '_blank', 'popup,width=500,height=650');
    if (!popup) {
      setError('Allow pop-ups for this website and try again.');
      return;
    }
    setWaiting(true);
    const controller = new AbortController();
    const deadline = Date.now() + 240_000;
    const timer = window.setInterval(() => {
      if (popup.closed || Date.now() >= deadline) {
        stop();
        if (!popup.closed) popup.close();
        reset();
        setWaiting(false);
        setError('Verification window closed. Please try again.');
      }
    }, 1000);
    function stop() {
      window.clearInterval(timer);
      window.removeEventListener('message', receive);
    }
    async function receive(event: MessageEvent) {
      if (event.source !== popup ||
          !['https://www.phone.email', 'https://auth.phone.email'].includes(event.origin) ||
          typeof event.data?.user_json_url !== 'string') return;
      stop();
      try {
        const result = await apiFetch<{ accessToken: string }>('/auth/phone-email', {
          method: 'POST',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          body: JSON.stringify({ userJsonUrl: event.data.user_json_url, turnstileToken, name }),
        });
        if (!controller.signal.aborted) {
          localStorage.setItem('adf_patient_token', result.accessToken);
          onVerified(result.accessToken);
        }
      } catch {
        if (!controller.signal.aborted) setError('Could not verify your Indian mobile number. Please try again.');
      } finally {
        if (!controller.signal.aborted) {
          setWaiting(false);
          reset();
        }
      }
    }
    window.addEventListener('message', receive);
    cleanup.current = () => {
      stop();
      controller.abort();
      if (!popup.closed) popup.close();
    };
  }

  return (
    <div className="space-y-2">
      <button type="button" disabled={!turnstileToken || waiting} onClick={start}
        className="min-h-[48px] w-full rounded-xl bg-emerald-700 px-4 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
        {waiting ? 'Verifying your number…' : 'Verify mobile number'}
      </button>
      <p className="text-xs text-slate-600">Enter your +91 number and OTP in the Phone.Email window.</p>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    </div>
  );
}
