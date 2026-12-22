import { Global, Module } from '@nestjs/common';
import { DbService } from '../db/db.service';
import {
  MockEmailProvider,
  MockWhatsAppProvider,
  ResendEmailProvider,
  StubPushProvider,
  WhatsAppCloudProvider,
} from './messaging.provider';
import { RedisService } from './redis.service';
import { createSmsProvider } from './sms';
import { S3StorageProvider } from './storage.provider';
import { CloudflareTurnstileVerifier, MockTurnstileVerifier } from './turnstile.provider';

export const WHATSAPP_PROVIDER = 'WHATSAPP_PROVIDER';
export const SMS_PROVIDER = 'SMS_PROVIDER';
export const EMAIL_PROVIDER = 'EMAIL_PROVIDER';
export const PUSH_PROVIDER = 'PUSH_PROVIDER';
export const STORAGE_PROVIDER = 'STORAGE_PROVIDER';
export const TURNSTILE_VERIFIER = 'TURNSTILE_VERIFIER';

@Global()
@Module({
  providers: [
    DbService,
    RedisService,
    {
      provide: WHATSAPP_PROVIDER,
      useFactory: () =>
        process.env.WHATSAPP_PROVIDER === 'whatsapp_cloud'
          ? new WhatsAppCloudProvider()
          : new MockWhatsAppProvider(),
    },
    {
      provide: SMS_PROVIDER,
      useFactory: createSmsProvider,
    },
    {
      provide: EMAIL_PROVIDER,
      useFactory: () => process.env.EMAIL_PROVIDER === 'resend' ? new ResendEmailProvider() : new MockEmailProvider(),
    },
    {
      provide: PUSH_PROVIDER,
      useFactory: () => new StubPushProvider(),
    },
    {
      provide: STORAGE_PROVIDER,
      useClass: S3StorageProvider,
    },
    {
      provide: TURNSTILE_VERIFIER,
      useFactory: () =>
        process.env.TURNSTILE_PROVIDER === 'cloudflare'
          ? new CloudflareTurnstileVerifier()
          : new MockTurnstileVerifier(),
    },
  ],
  exports: [
    DbService,
    RedisService,
    WHATSAPP_PROVIDER,
    SMS_PROVIDER,
    EMAIL_PROVIDER,
    PUSH_PROVIDER,
    STORAGE_PROVIDER,
    TURNSTILE_VERIFIER,
  ],
})
export class ProvidersModule {}
