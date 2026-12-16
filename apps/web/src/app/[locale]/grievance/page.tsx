export default function GrievancePage() {
  const email = process.env.NEXT_PUBLIC_GRIEVANCE_EMAIL || 'grievance@aligarhdoctorfinder.in';
  const phone = process.env.NEXT_PUBLIC_SUPPORT_PHONE || '+91-571-0000000';

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h1 className="text-2xl font-extrabold text-slate-900">
          Grievance Redressal Officer (DPDP Act 2023)
        </h1>
        <p className="text-sm text-slate-700">
          For data privacy requests, incorrect doctor information reports, or clinic booking complaints in Aligarh, please contact our Grievance Officer:
        </p>
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm space-y-1">
          <p><strong>Officer:</strong> Grievance Officer, Aligarh Doctor Finder</p>
          <p><strong>Email:</strong> {email}</p>
          <p><strong>Phone / WhatsApp Support:</strong> {phone}</p>
          <p><strong>Acknowledgement SLA:</strong> Within 48 hours</p>
        </div>
      </div>
    </div>
  );
}
