'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { Languages, Menu, PhoneCall, Stethoscope, X } from 'lucide-react';
import { useState } from 'react';

export function Navbar() {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'hi';
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const toggleLocale = () => {
    const next = locale === 'en' ? 'hi' : 'en';
    router.replace(pathname, { locale: next });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold text-slate-900">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <Stethoscope className="h-5 w-5" />
          </span>
          <span className="text-base sm:text-lg leading-tight">{t('brand')}</span>
        </Link>

        <nav className="hidden items-center gap-5 text-sm font-medium text-slate-700 md:flex">
          <Link href="/search" className="hover:text-emerald-700">
            {t('nav.findDoctors')}
          </Link>
          <Link href="/bookings" className="hover:text-emerald-700">
            {t('nav.myBookings')}
          </Link>
          <Link href="/emergency" className="inline-flex items-center gap-1 text-rose-700 hover:text-rose-800">
            <PhoneCall className="h-4 w-4" />
            {t('nav.emergency')}
          </Link>
          <Link href="/doctor-portal" className="hover:text-emerald-700">
            {t('nav.doctorPortal')}
          </Link>
          <Link href="/clinic-portal" className="hover:text-emerald-700">
            {t('nav.clinicPortal')}
          </Link>
          <Link href="/admin" className="hover:text-emerald-700">
            {t('nav.admin')}
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLocale}
            aria-label="Switch language"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Languages className="h-4 w-4 text-emerald-700" />
            <span>{t('common.language')}</span>
          </button>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle menu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 md:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-2 text-base font-medium">
            <Link href="/search" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.findDoctors')}
            </Link>
            <Link href="/bookings" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.myBookings')}
            </Link>
            <Link href="/emergency" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-rose-700 hover:bg-rose-50">
              {t('nav.emergency')}
            </Link>
            <Link href="/doctor-portal" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.doctorPortal')}
            </Link>
            <Link href="/clinic-portal" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.clinicPortal')}
            </Link>
            <Link href="/admin" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.admin')}
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
