export interface TurnstileVerifier {
  verify(token: string, remoteIp?: string): Promise<boolean>;
}

export class MockTurnstileVerifier implements TurnstileVerifier {
  async verify(token: string): Promise<boolean> {
    if (!token || token === 'fail-turnstile') return false;
    return true;
  }
}

export class CloudflareTurnstileVerifier implements TurnstileVerifier {
  async verify(token: string, remoteIp?: string): Promise<boolean> {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret || !token) return false;
    const body = new URLSearchParams({ secret, response: token });
    if (remoteIp) body.set('remoteip', remoteIp);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { success?: boolean };
    return Boolean(json.success);
  }
}
