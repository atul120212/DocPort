export type AuthOptions = {
  supabase: { url: string; key: string } | null;
  mobile: 'sms' | 'phone_email' | null;
};

export async function newClient(config: NonNullable<AuthOptions['supabase']>) {
  const { AuthClient } = await import('@supabase/auth-js');
  return new AuthClient({
    url: config.url + '/auth/v1',
    headers: { apikey: config.key },
    flowType: 'pkce',
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  });
}

// Keep the PKCE verifier in the opener. Only the short-lived code comes back.
export async function googleLogin(client: ReturnType<typeof newClient>, signal: AbortSignal) {
  const popup = window.open('about:blank', '_blank', 'popup,width=500,height=680');
  if (!popup) throw new Error('Allow pop-ups to continue with Google.');
  try {
    const auth = await client;
    const { data, error } = await auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + '/auth-callback.html', skipBrowserRedirect: true },
    });
    if (error || !data.url || signal.aborted) throw new Error('Google sign-in is unavailable.');
    const code = await new Promise<string>((resolve, reject) => {
      const deadline = Date.now() + 240000;
      function cleanup() {
        clearInterval(timer);
        window.removeEventListener('message', receive);
        signal.removeEventListener('abort', cancel);
      }
      function cancel() {
        cleanup();
        reject(new Error('Google sign-in was cancelled or timed out.'));
      }
      function receive(event: MessageEvent) {
        if (event.origin !== location.origin || event.source !== popup || event.data?.type !== 'docport-google') return;
        if (typeof event.data.code !== 'string' || !event.data.code) return cancel();
        cleanup();
        resolve(event.data.code);
      }
      const timer = window.setInterval(() => {
        if (popup.closed || Date.now() > deadline) cancel();
      }, 750);
      signal.addEventListener('abort', cancel);
      window.addEventListener('message', receive);
      popup.location.href = data.url;
    });
    const result = await auth.exchangeCodeForSession(code, data.flowId ? { flowId: data.flowId } : undefined);
    if (!result.data.session) throw new Error('Google sign-in failed. Please try again.');
    return result.data.session.access_token;
  } finally {
    if (!popup.closed) popup.close();
  }
}

export function savedPatientToken() {
  const token = localStorage.getItem('adf_patient_token');
  if (!token) return '';
  try {
    // Only a UI expiry check. The API verifies the signature and role.
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp * 1000 > Date.now() + 5000) return token;
  } catch { /* Discard malformed local state. */ }
  localStorage.removeItem('adf_patient_token');
  return '';
}
