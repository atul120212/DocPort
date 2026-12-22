'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

interface Widget {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
}

const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const localMock = !sitekey && process.env.NODE_ENV === 'development';

export function useVerification() {
  const [token, setToken] = useState(localMock ? 'local-development' : '');
  const [attempt, setAttempt] = useState(0);
  return {
    token,
    reset() {
      if (!localMock) {
        setToken('');
        setAttempt(n => n + 1);
      }
    },
    widget: localMock ? null : <Verification key={attempt} onToken={setToken} />,
  };
}

function Verification({ onToken }: { onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const api = (window as Window & { turnstile?: Widget }).turnstile;
    if (!ready || !api || !container.current) return;
    const id = api.render(container.current, {
      sitekey, size: 'flexible',
      callback: (token: string) => { setFailed(false); onToken(token); },
      'expired-callback': () => onToken(''),
      'error-callback': () => { onToken(''); setFailed(true); },
    });
    return () => api.remove(id);
  }, [ready, onToken]);

  if (!sitekey) return <p role="alert">Verification is unavailable.</p>;
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)} onError={() => setFailed(true)} />
      <div ref={container} />
      {failed && <p role="alert">Verification failed. Reload this page to retry.</p>}
    </>
  );
}
