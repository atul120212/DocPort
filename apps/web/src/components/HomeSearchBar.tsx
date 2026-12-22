'use client';

import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/routing';
import { LocateFixed, Search } from 'lucide-react';
import { AreaItem } from '@/lib/fallback-catalog';

export function HomeSearchBar({ areas }: { areas: AreaItem[] }) {
  const t = useTranslations('home');
  const locale = useLocale() as 'en' | 'hi';
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [locating, setLocating] = useState(false);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const q = String(data.get('q') || '');
    const area = String(data.get('area') || '');
    const qs = new URLSearchParams();
    if (q.trim()) qs.set('q', q.trim());
    if (area) qs.set('area', area);
    startTransition(() => router.push(`/search?${qs.toString()}`));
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
      className="rounded-2xl border border-emerald-100 bg-white p-2.5 shadow-[0_8px_30px_#105e5814] flex flex-col gap-2.5 sm:grid sm:grid-cols-2 lg:flex lg:flex-row lg:items-center"
    >
      <div className="col-span-2 flex flex-1 items-center gap-2 rounded-xl bg-slate-50 px-3 focus-within:ring-2 focus-within:ring-emerald-600 min-h-[48px]">
        <Search className="h-5 w-5 shrink-0 text-slate-400" />
        <input
          type="search"
          name="q"
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          className="w-full bg-transparent text-base text-slate-900 placeholder:text-slate-500 focus:outline-none"
        />
      </div>

      <select
        name="area"
        aria-label={t('allAreas')}
        className="min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-800"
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
          disabled={pending}
          className="inline-flex min-h-[48px] flex-1 lg:flex-none items-center justify-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          {pending ? (locale === 'hi' ? 'खोज रहे हैं…' : 'Searching…') : t('searchButton')}
        </button>
      </div>
    </form>
  );
}
