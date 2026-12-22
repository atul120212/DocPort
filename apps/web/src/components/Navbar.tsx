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
    setOpen(false);
    router.replace(pathname + window.location.search, { locale: next });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3.5">
        <Link prefetch={false} href="/" className="flex items-center gap-2 font-bold text-slate-900">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <Stethoscope className="h-5 w-5" />
          </span>
          <span className="text-sm sm:text-lg leading-tight tracking-tight">{t('brand')}</span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-semibold text-slate-700 lg:flex">
          <Link prefetch={false} href="/search" className="hover:text-emerald-700">
            {t('nav.findDoctors')}
          </Link>
          <Link prefetch={false} href="/bookings" className="hover:text-emerald-700">
            {t('nav.myBookings')}
          </Link>
          <Link prefetch={false} href="/emergency" className="inline-flex items-center gap-1 text-rose-700 hover:text-rose-800">
            <PhoneCall className="h-4 w-4" />
            {t('nav.emergency')}
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLocale}
            aria-label="Switch language"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 sm:px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Languages className="hidden sm:block h-4 w-4 text-emerald-700" />
            <span>{t('common.language')}</span>
          </button>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label="Toggle menu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="absolute right-3 top-full w-64 rounded-b-2xl border border-slate-200 bg-white p-3 shadow-lg">
          <div className="flex flex-col gap-2 text-base font-medium">
            <Link prefetch={false} href="/search" onClick={() => setOpen(false)} className="lg:hidden rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.findDoctors')}
            </Link>
            <Link prefetch={false} href="/bookings" onClick={() => setOpen(false)} className="lg:hidden rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.myBookings')}
            </Link>
            <Link prefetch={false} href="/emergency" onClick={() => setOpen(false)} className="lg:hidden rounded-lg px-3 py-2.5 text-rose-700 hover:bg-rose-50">
              {t('nav.emergency')}
            </Link>
            <Link prefetch={false} href="/doctor-portal" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.doctorPortal')}
            </Link>
            <Link prefetch={false} href="/clinic-portal" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.clinicPortal')}
            </Link>
            <Link prefetch={false} href="/admin" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-100">
              {t('nav.admin')}
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
