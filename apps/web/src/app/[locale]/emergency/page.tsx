import { ALIGARH_HELPLINES, MEDICAL_DISCLAIMER } from '@adf/shared';
import { PhoneCall } from 'lucide-react';

export default async function EmergencyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const loc = locale as 'en' | 'hi';

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 space-y-2">
        <h1 className="text-2xl font-extrabold text-rose-950">
          {loc === 'hi'
            ? 'अलीगढ़ आपातकालीन एवं हेल्पलाइन नंबर'
            : 'Aligarh Emergency & Hospital Helplines'}
        </h1>
        <p className="text-sm text-rose-900">{MEDICAL_DISCLAIMER[loc]}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {ALIGARH_HELPLINES.map((h) => (
          <div
            key={h.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4 shadow-sm"
          >
            <div className="space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
                {h.category.replace('_', ' ')}
              </span>
              <h2 className="text-lg font-bold text-slate-900">
                {loc === 'hi' ? h.nameHi : h.nameEn}
              </h2>
              <p className="text-xs text-slate-600">
                {loc === 'hi' ? h.addressHi : h.addressEn}
              </p>
            </div>

            <a
              href={`tel:${h.phone}`}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-700"
            >
              <PhoneCall className="h-4 w-4" />
              Call {h.phone}
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}
