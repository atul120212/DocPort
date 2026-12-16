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
            ? 'अलीगढ़ डॉक्टर फाइंडर केवल अपॉइंटमेंट बुक करने और रिमाइंडर भेजने के लिए आपका नाम, मोबाइल नंबर और बुकिंग विवरण एकत्र करता है। हम कोई चिकित्सा सलाह नहीं देते और आपका डेटा किसी तीसरे पक्ष को नहीं बेचते।'
            : 'Aligarh Doctor Finder collects the minimum personal data required (name, mobile number, and optional family member details) solely to schedule clinic appointments and send WhatsApp/SMS/email reminders.'}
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
