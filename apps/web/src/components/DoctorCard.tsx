'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { BadgeCheck, Calendar, Clock, MapPin, Navigation, Star } from 'lucide-react';
import { DoctorSearchCard } from '@/lib/fallback-catalog';

export function DoctorCard({ doctor }: { doctor: DoctorSearchCard }) {
  const t = useTranslations('doctorCard');
  const homeT = useTranslations('home');
  const locale = useLocale() as 'en' | 'hi';

  const specNames = doctor.specialties
    .map((s) => (locale === 'hi' ? s.nameHi || s.name_hi : s.nameEn || s.name_en))
    .filter(Boolean)
    .join(', ');

  const areaName = locale === 'hi' ? doctor.clinic.areaNameHi : doctor.clinic.areaNameEn;
  const timingSample = doctor.timings[0]
    ? `${doctor.timings[0].startTime} – ${doctor.timings[0].endTime}`
    : '09:30 – 13:30';

  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${doctor.clinic.lat},${doctor.clinic.lng}`;

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 transition-colors hover:border-emerald-300">
      <div className="flex flex-col gap-4 sm:flex-row sm:justify-between">
        <div className="flex min-w-0 gap-3">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-700 font-bold text-xl">
            {doctor.photoUrl ? (
              <img
                src={doctor.photoUrl}
                alt={doctor.name}
                loading="lazy"
                decoding="async"
                width={56}
                height={56}
                className="h-full w-full object-cover"
              />
            ) : (
              doctor.name.replace(/^Dr\.?\s+/i, '').split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase()
            )}
          </div>

          <div className="min-w-0 space-y-1 break-words">
            <div className="flex flex-wrap items-center gap-2">
              <Link prefetch={false}
                href={`/doctor/${doctor.slug}`}
                className="text-lg font-bold text-slate-900 hover:text-emerald-700"
              >
                {doctor.name}
              </Link>
              {doctor.verified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 border border-emerald-200">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  {t('verified')}
                </span>
              )}
              {doctor.isSponsored && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 border border-amber-200">
                  {homeT('sponsoredBadge')}
                </span>
              )}
            </div>

            <p className="text-sm font-medium text-emerald-800">{specNames}</p>
            <p className="text-xs text-slate-600">
              {doctor.qualifications.join(', ')} · {t('yearsExp', { years: doctor.experienceYears })}
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-700">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-slate-500" />
                {doctor.clinic.name}, {areaName}
                {doctor.distanceKm != null ? ` (${doctor.distanceKm} km)` : ''}
              </span>
              {doctor.rating !== null && doctor.rating !== undefined && (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  {doctor.rating} ({doctor.reviewCount})
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:shrink-0 justify-between gap-3 border-t border-slate-100 pt-3 sm:border-t-0 sm:pt-0 sm:items-end sm:text-right">
          <div className="flex items-center justify-between sm:block">
            <span className="text-xs text-slate-500 block">{t('feeLabel')}</span>
            <span className="text-lg font-bold text-slate-900">₹{doctor.fee}</span>
          </div>

          <div className="space-y-1 text-xs text-slate-700">
            <div className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-slate-500" />
              <span>
                {t('timings')}: {timingSample} IST
              </span>
            </div>
            <div className="flex items-center gap-1.5 sm:justify-end font-semibold text-emerald-700">
              <Calendar className="h-3.5 w-3.5" />
              <span>
                {t('nextSlot')}:{' '}
                {doctor.nextAvailableSlot
                  ? `${doctor.nextAvailableSlot.dateIst} ${doctor.nextAvailableSlot.startIst}`
                  : t('noSlots')}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3">
        <Link prefetch={false}
          href={`/book/${doctor.doctorClinicId}?slug=${doctor.slug}`}
          className="inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          {t('bookNow')}
        </Link>
        <Link prefetch={false}
          href={`/doctor/${doctor.slug}`}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          {t('viewProfile')}
        </Link>
        <a
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Navigation className="h-3.5 w-3.5" />
          {t('directions')}
        </a>
      </div>
    </article>
  );
}
