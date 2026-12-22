export interface SendMessageResult {
  providerMsgId: string;
  delivered: boolean;
  error?: string;
}

export interface WhatsAppProvider {
  sendTemplate(params: {
    toPhone: string;
    templateKey: string;
    language: string;
    body: string;
    variables: Record<string, string>;
  }): Promise<SendMessageResult>;
}

export interface SmsProvider {
  sendSms(params: { toPhone: string; body: string; otp?: string }): Promise<SendMessageResult>;
}

export interface EmailProvider {
  sendEmail(params: { toEmail: string; subject: string; body: string; idempotencyKey?: string }): Promise<SendMessageResult>;
}

export class ResendEmailProvider implements EmailProvider {
  async sendEmail(params: Parameters<EmailProvider['sendEmail']>[0]): Promise<SendMessageResult> {
    const { RESEND_API_KEY, EMAIL_FROM } = process.env;
    const failed = { delivered: false, providerMsgId: '' };
    if (!RESEND_API_KEY || !EMAIL_FROM) return { ...failed, error: 'RESEND_NOT_CONFIGURED' };
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: {
          Authorization: 'Bearer ' + RESEND_API_KEY,
          'Content-Type': 'application/json',
          ...(params.idempotencyKey ? { 'Idempotency-Key': params.idempotencyKey } : {}),
        },
        body: JSON.stringify({ from: EMAIL_FROM, to: [params.toEmail], subject: params.subject, text: params.body }),
      });
      if (!response.ok) return { ...failed, error: 'RESEND_HTTP_' + response.status };
      const result = await response.json() as { id?: string };
      if (typeof result.id === 'string' && result.id) return { delivered: true, providerMsgId: result.id };
    } catch {
      // Provider messages may contain recipient data. Keep only the failure category.
    }
    return { ...failed, error: 'RESEND_UNCONFIRMED' };
  }
}

export interface PushProvider {
  sendPush(params: { userId: string; title: string; body: string }): Promise<SendMessageResult>;
}

export class MockWhatsAppProvider implements WhatsAppProvider {
  async sendTemplate(params: {
    toPhone: string;
    templateKey: string;
    language: string;
    body: string;
  }): Promise<SendMessageResult> {
    if (params.toPhone.endsWith('0000')) {
      return {
        providerMsgId: '',
        delivered: false,
        error: 'MOCK_WHATSAPP_UNDELIVERABLE',
      };
    }
    return {
      providerMsgId: `mock-wa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      delivered: true,
    };
  }
}

export class MockSmsProvider implements SmsProvider {
  async sendSms(): Promise<SendMessageResult> {
    return {
      providerMsgId: `mock-sms-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      delivered: true,
    };
  }
}

export class MockEmailProvider implements EmailProvider {
  async sendEmail(): Promise<SendMessageResult> {
    return {
      providerMsgId: `mock-email-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      delivered: true,
    };
  }
}

export class StubPushProvider implements PushProvider {
  async sendPush(): Promise<SendMessageResult> {
    return {
      providerMsgId: `stub-push-${Date.now()}`,
      delivered: false,
      error: 'PUSH_DEFERRED_TO_R2',
    };
  }
}

export class WhatsAppCloudProvider implements WhatsAppProvider {
  async sendTemplate(params: {
    toPhone: string;
    templateKey: string;
    language: string;
    body: string;
    variables: Record<string, string>;
  }): Promise<SendMessageResult> {
    const token = process.env.WHATSAPP_CLOUD_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneNumberId) {
      return { providerMsgId: '', delivered: false, error: 'WHATSAPP_NOT_CONFIGURED' };
    }
    const resp = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: params.toPhone.replace('+', ''),
        type: 'template',
        template: {
          name: params.templateKey,
          language: { code: params.language === 'hi' ? 'hi' : 'en' },
        },
      }),
    });
    if (!resp.ok) {
      return { providerMsgId: '', delivered: false, error: `WHATSAPP_HTTP_${resp.status}` };
    }
    const data = (await resp.json()) as { messages?: Array<{ id: string }> };
    return {
      providerMsgId: data.messages?.[0]?.id || 'wa-sent',
      delivered: true,
    };
  }
}

export class Msg91SmsProvider implements SmsProvider {
  async sendSms(params: { toPhone: string; body: string; otp?: string }): Promise<SendMessageResult> {
    const authKey = process.env.MSG91_AUTH_KEY;
    if (!authKey) {
      return { providerMsgId: '', delivered: false, error: 'MSG91_NOT_CONFIGURED' };
    }
    if (params.otp) {
      const template = process.env.MSG91_TEMPLATE_ID;
      if (!template) return { providerMsgId: '', delivered: false, error: 'OTP_TEMPLATE_MISSING' };
      const query = new URLSearchParams({
        template_id: template, mobile: params.toPhone.replace('+', ''), otp: params.otp,
      });
      const response = await fetch(`https://control.msg91.com/api/v5/otp?${query}`, {
        method: 'POST', headers: { authkey: authKey, 'Content-Type': 'application/json' },
        body: '{}', signal: AbortSignal.timeout(8000),
      });
      const data = await response.json() as { type?: string; request_id?: string };
      if (response.ok && data.type === 'success' && data.request_id) {
        return { providerMsgId: data.request_id, delivered: true };
      }
      return { providerMsgId: '', delivered: false, error: 'OTP_SEND_FAILED' };
    }
    const resp = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: { authkey: authKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: process.env.MSG91_SENDER_ID || 'ALGDOC',
        mobiles: params.toPhone.replace('+', ''),
        message: params.body,
      }),
    });
    if (!resp.ok) {
      return { providerMsgId: '', delivered: false, error: `MSG91_HTTP_${resp.status}` };
    }
    const data = (await resp.json()) as { request_id?: string };
    return { providerMsgId: data.request_id || 'msg91-sent', delivered: true };
  }
}
