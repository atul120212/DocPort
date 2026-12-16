'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/routing';
import { LocateFixed, Search } from 'lucide-react';
import { AreaItem } from '@/lib/fallback-catalog';

export function HomeSearchBar({ areas }: { areas: AreaItem[] }) {
  const t = useTranslations('home');
  const locale = useLocale() as 'en' | 'hi';
  const router = useRouter();
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [locating, setLocating] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (q.trim()) qs.set('q', q.trim());
    if (area) qs.set('area', area);
    router.push(`/search?${qs.toString()}`);
  };

  const handleNearMe = () => {
    if (!navigator.geolocation) {
      router.push('/search');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        router.push(
          `/search?lat=${pos.coords.latitude.toFixed(5)}&lng=${pos.coords.longitude.toFixed(5)}&sort=distance`,
        );
      },
      () => {
        setLocating(false);
        router.push('/search');
      },
      { timeout: 6000 },
    );
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-slate-200 bg-white p-3 shadow-lg flex flex-col gap-2.5 sm:flex-row sm:items-center"
    >
      <div className="flex flex-1 items-center gap-2 rounded-xl bg-slate-50 px-3 min-h-[48px]">
        <Search className="h-5 w-5 shrink-0 text-slate-400" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          className="w-full bg-transparent text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
      </div>

      <select
        value={area}
        onChange={(e) => setArea(e.target.value)}
        aria-label={t('allAreas')}
        className="min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-800 focus:outline-none"
      >
        <option value="">{t('allAreas')}</option>
        {areas.map((a) => (
          <option key={a.id} value={a.slug}>
            {locale === 'hi' ? a.nameHi : a.nameEn}
          </option>
        ))}
      </select>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleNearMe}
          disabled={locating}
          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
        >
          <LocateFixed className="h-4 w-4" />
          <span>{locating ? '...' : t('nearMe')}</span>
        </button>

        <button
          type="submit"
          className="inline-flex min-h-[48px] flex-1 sm:flex-none items-center justify-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          {t('searchButton')}
        </button>
      </div>
    </form>
  );
}
