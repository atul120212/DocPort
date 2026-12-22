import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block', ...(process.env.E2E_CHANNEL ? { channel: process.env.E2E_CHANNEL } : {}) });
test.skip(!process.env.E2E_PATIENT_AUTH, 'Requires a live-mode test build with a test Turnstile site key');

const session = {
  access_token: 'simulated-supabase-access-token', refresh_token: 'simulation-only',
  expires_in: 3600, token_type: 'bearer', user: { id: 'test-patient', email: 'patient@example.org' },
};

test.beforeEach(async ({ context }) => {
  await context.route('https://challenges.cloudflare.com/**', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.turnstile={render(el, opts){ opts.callback(crypto.randomUUID()); return "widget"; },remove(){}}',
  }));
  await context.route('https://example.supabase.co/auth/v1/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/authorize')) {
      expect(url.searchParams.get('provider')).toBe('google');
      expect(url.searchParams.get('code_challenge')).toBeTruthy();
      const callback = new URL(url.searchParams.get('redirect_to')!);
      callback.searchParams.set('code', 'test-code');
      return route.fulfill({ status: 302, headers: { location: callback.href } });
    }
    const body = route.request().postDataJSON();
    if (url.pathname.endsWith('/otp')) {
      expect(body.gotrue_meta_security.captcha_token).toBeTruthy();
      return route.fulfill({ json: {} });
    }
    if (url.pathname.endsWith('/verify')) {
      expect(body.token).toBe('123456');
      expect(body.type).toBe('email');
    } else {
      expect(body.code_verifier).toBeTruthy();
      expect(body.auth_code).toBe('test-code');
    }
    return route.fulfill({ json: session });
  });
  await context.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice('/api/v1'.length);
    if (path === '/auth/options') return route.fulfill({ json: {
      supabase: { url: 'https://example.supabase.co', key: 'sb_publishable_test' }, mobile: null,
    } });
    if (path === '/auth/supabase') {
      expect(request.postDataJSON().accessToken).toBe(session.access_token);
      expect(request.postDataJSON().turnstileToken).toBeTruthy();
      return route.fulfill({ json: { accessToken: 'local-patient-token' } });
    }
    if (path.startsWith('/me/')) return route.fulfill({ json: [] });
    if (path === '/doctors/demo') return route.fulfill({ json: {
      id: 'demo', name: 'Demo Doctor', clinics: [{ doctorClinicId: 'clinic', clinic: { name: 'Clinic' }, fee: 200 }],
    } });
    if (path.endsWith('/slots')) return route.fulfill({ json: { slots: [{
      available: true, startUtc: '2030-01-01T04:00:00Z', startIst: '09:30', dateIst: '2030-01-01',
    }] } });
    if (path === '/appointments/hold') return route.fulfill({ json: {
      appointment: { id: 'held' }, holdToken: 'guest-hold', holdExpiresAt: new Date(Date.now() + 600000).toISOString(),
    } });
    if (path === '/appointments/held/confirm') {
      expect(request.headers().authorization).toBe('Bearer local-patient-token');
      expect(request.postDataJSON()).toMatchObject({ holdToken: 'guest-hold', patientDetails: { name: 'Test Patient' } });
      return route.fulfill({ json: { id: 'held', status: 'CONFIRMED' } });
    }
    return route.abort();
  });
});

test('signs into My Bookings by email without asking for a phone', async ({ page }) => {
  expect((await page.goto('/en/bookings'))?.status()).toBe(200);
  await page.getByLabel('Email address').fill('patient@example.org');
  await expect(page.locator('input[type=tel]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
});

test('keeps the held slot and form across Google sign-in', async ({ page }) => {
  expect((await page.goto('/en/book/clinic?slug=demo'))?.status()).toBe(200);
  await page.getByRole('button', { name: '09:30' }).click();
  await page.getByRole('button', { name: /Hold .*Continue/ }).click();
  await page.getByPlaceholder('Patient full name').fill('Test Patient');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Confirm Appointment' }).click();
  await expect(page.getByRole('heading', { name: 'Appointment Confirmed!' })).toBeVisible();
});
