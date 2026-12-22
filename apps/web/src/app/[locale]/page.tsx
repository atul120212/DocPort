import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { DoctorCard } from '@/components/DoctorCard';
import { HomeSearchBar } from '@/components/HomeSearchBar';
import { fetchAreas, fetchSearchDoctors, fetchSpecialties } from '@/lib/api';
import { ArrowRight, HeartHandshake, MapPin, PhoneCall, Baby, Bone, HeartPulse, Smile, Stethoscope, Venus } from 'lucide-react';

const icons = {
  'general-physician': [Stethoscope, 'bg-teal-50 text-teal-700'],
  cardiologist: [HeartPulse, 'bg-rose-50 text-rose-600'],
  dentist: [Smile, 'bg-sky-50 text-sky-700'],
  gynaecologist: [Venus, 'bg-violet-50 text-violet-700'],
  paediatrician: [Baby, 'bg-amber-50 text-amber-700'],
  orthopaedic: [Bone, 'bg-indigo-50 text-indigo-600'],
} as const;

async function Featured({ result }: { result: ReturnType<typeof fetchSearchDoctors> }) {
  const { items } = await result;
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        {items.slice(0, 2).map(doc => <DoctorCard key={doc.doctorClinicId} doctor={doc} />)}
      </div>
    </>
  );
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const loc = locale as 'en' | 'hi';
  const featured = fetchSearchDoctors({ limit: '2', sort: 'relevance' });
  const [t, { items: specialties }, { items: areas }] = await Promise.all([
    getTranslations('home'), fetchSpecialties(), fetchAreas(),
  ]);
  const symptoms = [
    ['Fever', 'बुखार'], ['Chest pain', 'सीने में दर्द'], ['Diabetes', 'मधुमेह'],
    ['Toothache', 'दांत दर्द'], ['Knee pain', 'घुटने का दर्द'],
  ];

  return (
    <div className="space-y-9 pb-8">
      <section className="border-b border-emerald-100 bg-gradient-to-r from-[#eafaf6] to-[#d6f5ee]">
        <div className="mx-auto max-w-6xl px-4 pb-7 sm:pb-9">
          <div className="relative flex items-center justify-between">
            <div className="py-7 sm:py-12 md:w-[65%] lg:py-14">
              <h1 className="text-[2rem] font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-[3.25rem]">
                {loc === 'hi' ? t('heroTitle') : <>Find a doctor in <span className="text-emerald-700">Aligarh</span></>}
              </h1>
              <p className="mt-3 text-sm text-slate-600 sm:text-base lg:text-lg">{t('heroSubtitle')}</p>
            </div>
            <div aria-hidden className="absolute bottom-0 right-3 hidden h-[92%] w-[32%] bg-[url('/icons/care.svg')] bg-contain bg-bottom bg-no-repeat md:block" />
          </div>
          <HomeSearchBar areas={areas} />
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="text-slate-600">{loc === 'hi' ? 'लोकप्रिय खोज' : 'Popular searches'}</span>
            {symptoms.map(([query, hindi]) => (
              <Link prefetch={false} key={query} href={`/search?q=${encodeURIComponent(query)}`}
                className="font-semibold text-emerald-800 hover:underline">
                {loc === 'hi' ? hindi : query}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Popular Specialties */}
      <section className="mx-auto max-w-6xl px-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">{t('popularSpecialties')}</h2>
          <Link prefetch={false} href="/search" className="text-sm font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1">
            {loc === 'hi' ? 'सभी देखें' : 'View all'} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-3 md:grid-cols-6 gap-2 sm:gap-4">
          {specialties.map((spec) => {
            const [Icon, color] = icons[spec.slug as keyof typeof icons] || icons['general-physician'];
            return (
              <Link prefetch={false}
                key={spec.id}
                href={`/aligarh/${spec.slug}`}
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-1 py-4 text-center transition-colors hover:border-emerald-400 hover:bg-emerald-50/40 min-h-[104px]"
              >
                <span className={`flex h-12 w-12 items-center justify-center rounded-full ${color}`}>
                  <Icon strokeWidth={1.8} />
                </span>
                <span className="text-xs lg:text-sm font-semibold text-slate-900">
                  {loc === 'hi' ? spec.nameHi : spec.nameEn}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Featured Doctors */}
      <section className="mx-auto max-w-6xl px-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">{t('featuredDoctors')}</h2>
          <Link prefetch={false} href="/search" className="text-sm font-semibold text-emerald-700 hover:underline">
            {loc === 'hi' ? 'सभी डॉक्टर' : 'Browse all doctors'}
          </Link>
        </div>
        <Suspense fallback={<div className="h-60 rounded-2xl bg-slate-100" />}>
          <Featured result={featured} />
        </Suspense>
      </section>

      {/* Popular Aligarh Areas */}
      <section className="mx-auto max-w-6xl px-4 space-y-4">
        <h2 className="text-xl font-bold text-slate-900">{t('popularAreas')}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {areas.map((area) => (
            <Link prefetch={false}
              key={area.id}
              href={`/search?area=${area.slug}`}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-semibold text-slate-800 hover:border-emerald-400 hover:text-emerald-800"
            >
              <MapPin className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{loc === 'hi' ? area.nameHi : area.nameEn}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Non-diagnostic Health Tips + Emergency Banner */}
      <section className="mx-auto max-w-6xl px-4 grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <HeartHandshake className="h-5 w-5 text-emerald-600" />
            <h2>{t('healthTipsTitle')}</h2>
          </div>
          <ul className="grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
            <li className="rounded-xl bg-slate-50 p-3">
              {loc === 'hi'
                ? 'क्लीनिक जाते समय अपनी पुरानी रिपोर्ट और चल रही दवाइयों का पर्चा साथ रखें।'
                : 'Carry recent prescriptions and lab reports to make your clinic consultation faster.'}
            </li>
            <li className="rounded-xl bg-slate-50 p-3">
              {loc === 'hi'
                ? 'बुखार 3 दिन से अधिक रहे या सांस लेने में तकलीफ हो तो तुरंत डॉक्टर को दिखाएं।'
                : 'Consult a qualified physician promptly for persistent fever or shortness of breath.'}
            </li>
          </ul>
        </div>

        <Link prefetch={false}
          href="/emergency"
          className="flex flex-col justify-between rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-950 hover:bg-rose-100"
        >
          <div className="space-y-2">
            <PhoneCall className="h-6 w-6 text-rose-700" />
            <h2 className="text-base font-bold">{t('emergencyBanner')}</h2>
          </div>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-rose-700">
            {loc === 'hi' ? 'हेल्पलाइन नंबर देखें' : 'View Aligarh Helplines'} <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </section>
    </div>
  );
}
