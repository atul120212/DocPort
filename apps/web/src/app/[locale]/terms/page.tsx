import { MEDICAL_DISCLAIMER } from '@adf/shared';

export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const loc = locale as 'en' | 'hi';

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h1 className="text-2xl font-extrabold text-slate-900">Terms of Use & Review Policy</h1>
        <p className="text-sm text-slate-700">{MEDICAL_DISCLAIMER[loc]}</p>
        <ul className="list-disc pl-5 text-sm text-slate-700 space-y-2">
          <li>Appointments may be cancelled or rescheduled free of charge up to 2 hours before the slot start time (max 2 reschedules per booking).</li>
          <li>Reviews are strictly limited to verified patients whose appointment status is COMPLETED.</li>
          <li>Sponsored/featured placements are capped at 2 results per search and clearly labelled as Sponsored.</li>
        </ul>
      </div>
    </div>
  );
}
