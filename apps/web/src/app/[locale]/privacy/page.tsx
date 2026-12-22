import { CURRENT_PRIVACY_VERSION } from '@adf/shared';

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isHi = locale === 'hi';

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
          DPDP Act 2023 · Version {CURRENT_PRIVACY_VERSION}
        </span>
        <h1 className="text-2xl font-extrabold text-slate-900">
          {isHi ? 'गोपनीयता नीति (Privacy Notice)' : 'Privacy Policy & DPDP Notice'}
        </h1>
        <p className="text-sm text-slate-700 leading-relaxed">
          {isHi
            ? 'हम आपका नाम, ईमेल या मोबाइल नंबर और बुकिंग विवरण साइन इन, अपॉइंटमेंट और पुष्टि के लिए उपयोग करते हैं। Google या ईमेल से साइन इन करने पर Supabase आपकी पहचान सत्यापित करता है। Resend ईमेल कोड और अपॉइंटमेंट की पुष्टि भेजता है। Cloudflare Turnstile स्वचालित अनुरोधों से बचाता है।'
            : 'We use your name, email or mobile number and booking details to sign you in, schedule appointments and send confirmations. Supabase verifies Google and email sign-ins. Resend processes your email address to send sign-in codes and appointment times. Cloudflare Turnstile checks for automated requests.'}
        </p>
        <ul className="list-disc pl-5 text-sm text-slate-700 space-y-1.5">
          <li>Consent is versioned and recorded prior to appointment confirmation.</li>
          <li>Verification documents uploaded by doctors are stored privately and accessed via short-lived signed URLs.</li>
          <li>Patients can export or erase their personal data at any time from My Bookings.</li>
          <li>Retention period: appointment audit records are retained for 5 years or anonymized upon deletion request.</li>
        </ul>
      </div>
    </div>
  );
}
