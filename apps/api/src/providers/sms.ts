import { MockSmsProvider, Msg91SmsProvider, SmsProvider } from './messaging.provider';

// Register server-side SMS adapters here. The browser only needs to know the sign-in method.
const adapters = new Map<string, { create: () => SmsProvider; required: string[] }>([
  ['msg91', { create: () => new Msg91SmsProvider(), required: ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'] }],
]);

export function mobileMethod(env: NodeJS.ProcessEnv) {
  if (env.OTP_PROVIDER === 'phone_email') return 'phone_email';
  if (env.OTP_PROVIDER === 'mock' && env.NODE_ENV !== 'production' && !env.VERCEL) return 'sms';
  if (env.OTP_PROVIDER === env.SMS_PROVIDER && adapters.has(env.OTP_PROVIDER || '')) return 'sms';
  return null;
}

export function smsSettings(env: NodeJS.ProcessEnv, invalid: Set<string>) {
  const mobile = env.OTP_PROVIDER || 'disabled';
  const adapter = adapters.get(mobile);
  if (!adapter && !['disabled', 'phone_email'].includes(mobile)) invalid.add('OTP_PROVIDER');
  if ((env.SMS_PROVIDER || 'disabled') !== (adapter ? mobile : 'disabled')) invalid.add('SMS_PROVIDER');
  return adapter?.required ?? [];
}

export function createSmsProvider(): SmsProvider {
  const adapter = adapters.get(process.env.SMS_PROVIDER || '');
  if (adapter) return adapter.create();
  if (process.env.SMS_PROVIDER === 'mock' && process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    return new MockSmsProvider();
  }
  return { sendSms: async () => ({ providerMsgId: '', delivered: false, error: 'SMS_DISABLED' }) };
}
