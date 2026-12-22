import { MEDICAL_DISCLAIMER } from '@adf/shared';
import { Link } from '@/i18n/routing';

export function Footer({ locale }: { locale: 'en' | 'hi' }) {
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-8 space-y-5">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950">
          <strong className="font-semibold">
            {locale === 'hi' ? 'चिकित्सा अस्वीकरण (Medical Disclaimer): ' : 'Medical Disclaimer: '}
          </strong>
          {MEDICAL_DISCLAIMER[locale]}
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between text-sm text-slate-600">
          <div>
            <p className="font-semibold text-slate-900">
              {locale === 'hi' ? 'अलीगढ़ डॉक्टर फाइंडर' : 'Aligarh Doctor Finder'}
            </p>
            <p className="text-xs">Aligarh, Uttar Pradesh, India · All timings displayed in IST (Asia/Kolkata)</p>
          </div>
          <div className="flex flex-wrap gap-4 text-sm font-medium">
            <Link prefetch={false} href="/emergency" className="text-rose-700 hover:underline">
              {locale === 'hi' ? 'आपातकालीन हेल्पलाइन' : 'Emergency Helplines'}
            </Link>
            <Link prefetch={false} href="/privacy" className="hover:text-emerald-700 hover:underline">
              {locale === 'hi' ? 'गोपनीयता नीति (DPDP)' : 'Privacy Policy (DPDP)'}
            </Link>
            <Link prefetch={false} href="/terms" className="hover:text-emerald-700 hover:underline">
              {locale === 'hi' ? 'नियम व शर्तें' : 'Terms of Use'}
            </Link>
            <Link prefetch={false} href="/grievance" className="hover:text-emerald-700 hover:underline">
              {locale === 'hi' ? 'शिकायत अधिकारी' : 'Grievance Contact'}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
