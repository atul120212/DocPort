'use client';

import { useState, useTransition } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from '@/i18n/routing';
import { DoctorCard } from './DoctorCard';
import { DeferredMap } from './DeferredMap';
import type { AreaItem, DoctorSearchCard, SpecialtyItem } from '@/lib/fallback-catalog';
import { Filter, List, LocateFixed, Map as MapIcon, Search } from 'lucide-react';

export function SearchClient({
  initialItems,
  specialties,
  areas,
  initialParams,
}: {
  initialItems: DoctorSearchCard[];
  specialties: SpecialtyItem[];
  areas: AreaItem[];
  initialParams: Record<string, string | undefined>;
}) {
  const locale = useLocale() as 'en' | 'hi';
  const router = useRouter();

  const [q, setQ] = useState(initialParams.q || '');
  const [specialty, setSpecialty] = useState(initialParams.specialty || '');
  const [area, setArea] = useState(initialParams.area || '');
  const [maxFee, setMaxFee] = useState(initialParams.maxFee || '');
  const [minExperience, setMinExperience] = useState(initialParams.minExperience || '');
  const [gender, setGender] = useState(initialParams.gender || '');
  const [language, setLanguage] = useState(initialParams.language || '');
  const [availability, setAvailability] = useState(initialParams.availability || '');
  const [sort, setSort] = useState(initialParams.sort || 'relevance');
  const [lat, setLat] = useState(initialParams.lat || '');
  const [lng, setLng] = useState(initialParams.lng || '');

  const [loading, startTransition] = useTransition();
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const items = initialItems;

  const runSearch = (overrides?: Partial<Record<string, string>>) => {
    const state = {
      q,
      specialty,
      area,
      maxFee,
      minExperience,
      gender,
      language,
      availability,
      sort,
      lat,
      lng,
      ...overrides,
    };
    const qs = new URLSearchParams();
    Object.entries(state).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    startTransition(() => {
      router.replace(`/search?${qs.toString()}`, { scroll: false });
    });
  };

  const handleNearMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const nextLat = pos.coords.latitude.toFixed(5);
      const nextLng = pos.coords.longitude.toFixed(5);
      setLat(nextLat);
      setLng(nextLng);
      setSort('distance');
      runSearch({ lat: nextLat, lng: nextLng, sort: 'distance' });
    });
  };

  const mapPins = viewMode === 'list' ? [] : items.map((doc) => ({
    id: doc.doctorClinicId,
    title: doc.name,
    subtitle: `${doc.clinic.name} · ₹${doc.fee}`,
    lat: doc.clinic.lat,
    lng: doc.clinic.lng,
  }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 space-y-5">
      <h1 className="text-2xl font-bold tracking-tight">{locale === 'hi' ? 'अलीगढ़ में डॉक्टर' : 'Doctors in Aligarh'}</h1>


      {/* Search Bar & Mode Toggle */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-2 gap-2.5 md:flex">
          <div className="col-span-2 flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 focus-within:ring-2 focus-within:ring-emerald-600 min-h-[44px]">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              type="search"
              aria-label={locale === 'hi' ? 'डॉक्टर खोजें' : 'Search doctors'}
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) runSearch(); }}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={
                locale === 'hi'
                  ? 'डॉक्टर, डिग्री या लक्षण'
                  : 'Doctor, degree or symptom'
              }
              className="w-full bg-transparent min-w-0 text-base focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleNearMe}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800"
          >
            <LocateFixed className="h-4 w-4" />
            {locale === 'hi' ? 'मेरे पास' : 'Near Me'}
          </button>

          <button
            type="button"
            onClick={() => runSearch()}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            {locale === 'hi' ? 'खोजें' : 'Apply'}
          </button>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-1">
          <select
            value={specialty}
            onChange={(e) => {
              setSpecialty(e.target.value);
              runSearch({ specialty: e.target.value });
            }}
            className="min-w-0 min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
          >
            <option value="">{locale === 'hi' ? 'सभी विशेषज्ञता' : 'All Specialties'}</option>
            {specialties.map((s) => (
              <option key={s.id} value={s.slug}>
                {locale === 'hi' ? s.nameHi : s.nameEn}
              </option>
            ))}
          </select>

          <select
            value={area}
            onChange={(e) => {
              setArea(e.target.value);
              runSearch({ area: e.target.value });
            }}
            className="min-w-0 min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
          >
            <option value="">{locale === 'hi' ? 'सभी क्षेत्र' : 'All Areas'}</option>
            {areas.map((a) => (
              <option key={a.id} value={a.slug}>
                {locale === 'hi' ? a.nameHi : a.nameEn}
              </option>
            ))}
          </select>

          <select
            value={maxFee}
            onChange={(e) => {
              setMaxFee(e.target.value);
              runSearch({ maxFee: e.target.value });
            }}
            className="min-w-0 min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
          >
            <option value="">{locale === 'hi' ? 'सभी फीस' : 'Any Fee'}</option>
            <option value="400">{locale === 'hi' ? '₹400 तक' : 'Up to ₹400'}</option>
            <option value="600">{locale === 'hi' ? '₹600 तक' : 'Up to ₹600'}</option>
            <option value="900">{locale === 'hi' ? '₹900 तक' : 'Up to ₹900'}</option>
          </select>

          <select
            value={minExperience}
            onChange={(e) => {
              setMinExperience(e.target.value);
              runSearch({ minExperience: e.target.value });
            }}
            className="min-w-0 min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
          >
            <option value="">{locale === 'hi' ? 'सभी अनुभव' : 'Any Experience'}</option>
            <option value="5">{locale === 'hi' ? '5+ वर्ष' : '5+ years'}</option>
            <option value="10">{locale === 'hi' ? '10+ वर्ष' : '10+ years'}</option>
            <option value="15">{locale === 'hi' ? '15+ वर्ष' : '15+ years'}</option>
          </select>

          <select
            value={gender}
            onChange={(e) => {
              setGender(e.target.value);
              runSearch({ gender: e.target.value });
            }}
            className="min-w-0 min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
          >
            <option value="">{locale === 'hi' ? 'सभी लिंग' : 'Any Gender'}</option>
            <option value="female">{locale === 'hi' ? 'महिला डॉक्टर' : 'Female Doctor'}</option>
            <option value="male">{locale === 'hi' ? 'पुरुष डॉक्टर' : 'Male Doctor'}</option>
          </select>

          <select
            value={availability}
            onChange={(e) => {
              setAvailability(e.target.value);
              runSearch({ availability: e.target.value });
            }}
            className="min-w-0 min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
          >
            <option value="">{locale === 'hi' ? 'उपलब्धता' : 'Any Availability'}</option>
            <option value="today">{locale === 'hi' ? 'आज उपलब्ध' : 'Available Today'}</option>
            <option value="tomorrow">{locale === 'hi' ? 'आज या कल' : 'Today or Tomorrow'}</option>
          </select>

          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              runSearch({ sort: e.target.value });
            }}
            className="min-w-0 min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
          >
            <option value="relevance">{locale === 'hi' ? 'प्रासंगिकता' : 'Sort: Relevance'}</option>
            <option value="fee_asc">{locale === 'hi' ? 'कम फीस पहले' : 'Fee: Low to High'}</option>
            <option value="fee_desc">{locale === 'hi' ? 'अधिक फीस पहले' : 'Fee: High to Low'}</option>
            <option value="experience">{locale === 'hi' ? 'सबसे अनुभवी' : 'Most Experienced'}</option>
            <option value="rating">{locale === 'hi' ? 'सर्वोत्तम रेटिंग' : 'Highest Rated'}</option>
            <option value="availability">{locale === 'hi' ? 'सबसे जल्दी' : 'Earliest Slot'}</option>
            <option value="distance">{locale === 'hi' ? 'सबसे पास' : 'Nearest Distance'}</option>
          </select>
        </div>
      </div>

      {/* Results Header + Map Toggle */}
      <div className="flex items-center justify-between">
        <p role="status" className="text-sm font-semibold text-slate-700 inline-flex items-center gap-1.5">
          <Filter className="h-4 w-4 text-emerald-700" />
          {loading ? (locale === 'hi' ? 'खोज रहे हैं…' : 'Updating results…') : `${items.length} ${locale === 'hi' ? 'डॉक्टर मिले' : items.length === 1 ? 'doctor found' : 'doctors found'}`}
        </p>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              viewMode === 'list' ? 'bg-emerald-600 text-white' : 'text-slate-700'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            {locale === 'hi' ? 'सूची' : 'List'}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              viewMode === 'map' ? 'bg-emerald-600 text-white' : 'text-slate-700'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            {locale === 'hi' ? 'नक्शा' : 'Map'}
          </button>
        </div>
      </div>

      {viewMode === 'map' && <DeferredMap pins={mapPins} heightClass="h-96" />}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-2">
          <p className="font-semibold text-slate-900">{locale === 'hi' ? 'इन फ़िल्टर से कोई डॉक्टर नहीं मिला।' : 'No doctors matched your filters.'}</p>
          <button
            type="button"
            onClick={() => {
              setQ('');
              setSpecialty('');
              setArea('');
              setMaxFee('');
              setMinExperience('');
              setGender('');
              setAvailability('');
              setLanguage('');
              setSort('relevance');
              setLat('');
              setLng('');
              runSearch({
                q: '',
                specialty: '',
                area: '',
                maxFee: '',
                minExperience: '',
                gender: '',
                availability: '',
                language: '',
                sort: 'relevance',
                lat: '',
                lng: '',
              });
            }}
            className="text-sm font-semibold text-emerald-700 hover:underline"
          >
            {locale === 'hi' ? 'सभी फ़िल्टर हटाएँ' : 'Clear all filters'}
          </button>
        </div>
      ) : (
        <div aria-busy={loading} className="space-y-4 aria-busy:opacity-60">
          {items.map((doc) => (
            <DoctorCard key={doc.doctorClinicId} doctor={doc} />
          ))}
        </div>
      )}
    </div>
  );
}
