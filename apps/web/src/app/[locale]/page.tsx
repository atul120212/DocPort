import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { DoctorCard } from '@/components/DoctorCard';
import { HomeSearchBar } from '@/components/HomeSearchBar';
import { fetchAreas, fetchSearchDoctors, fetchSpecialties } from '@/lib/api';
import { ArrowRight, HeartHandshake, MapPin, PhoneCall, ShieldCheck, Stethoscope } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const loc = locale as 'en' | 'hi';
  const t = await getTranslations('home');
  const commonT = await getTranslations('common');

  const [{ items: specialties }, { items: areas }, searchRes] = await Promise.all([
    fetchSpecialties(),
    fetchAreas(),
    fetchSearchDoctors({ limit: '4', sort: 'relevance' }),
  ]);

  const featured = searchRes.items.slice(0, 2);

  return (
    <div className="space-y-12 pb-10">
      {searchRes.isPreview && (
        <div className="bg-sky-50 border-b border-sky-200 px-4 py-2 text-center text-xs font-medium text-sky-900">
          {commonT('previewBanner')}
        </div>
      )}

      {/* Hero Section */}
      <section className="bg-gradient-to-b from-emerald-50 via-white to-slate-50 border-b border-slate-200">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14 space-y-6">
          <div className="max-w-3xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
              <ShieldCheck className="h-4 w-4" />
              Aligarh Verified Medical Directory
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
              {t('heroTitle')}
            </h1>
            <p className="text-sm sm:text-base text-slate-600">{t('heroSubtitle')}</p>
          </div>

          <HomeSearchBar areas={areas} />

          <div className="flex flex-wrap gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              {loc === 'hi' ? 'लोकप्रिय खोज:' : 'Quick symptom search:'}
            </span>
            {['Fever / Bukhar', 'Chest pain', 'Sugar / Diabetes', 'Daant dard', 'Knee pain'].map(
              (chip) => (
                <Link
                  key={chip}
                  href={`/search?q=${encodeURIComponent(chip.split('/')[0].trim())}`}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 hover:border-emerald-400 hover:text-emerald-800"
                >
                  {chip}
                </Link>
              ),
            )}
          </div>
        </div>
      </section>

      {/* Popular Specialties */}
      <section className="mx-auto max-w-6xl px-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">{t('popularSpecialties')}</h2>
          <Link href="/search" className="text-sm font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1">
            {loc === 'hi' ? 'सभी देखें' : 'View all'} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {specialties.map((spec) => (
            <Link
              key={spec.id}
              href={`/aligarh/${spec.slug}`}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-sm hover:border-emerald-400 hover:bg-emerald-50/40 min-h-[104px]"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <Stethoscope className="h-5 w-5" />
              </span>
              <span className="text-sm font-semibold text-slate-900">
                {loc === 'hi' ? spec.nameHi : spec.nameEn}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Popular Aligarh Areas */}
      <section className="mx-auto max-w-6xl px-4 space-y-4">
        <h2 className="text-xl font-bold text-slate-900">{t('popularAreas')}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {areas.map((area) => (
            <Link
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

      {/* Featured Doctors */}
      <section className="mx-auto max-w-6xl px-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">{t('featuredDoctors')}</h2>
          <Link href="/search" className="text-sm font-semibold text-emerald-700 hover:underline">
            {loc === 'hi' ? 'सभी डॉक्टर' : 'Browse all doctors'}
          </Link>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {featured.map((doc) => (
            <DoctorCard key={doc.doctorClinicId} doctor={doc} />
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

        <Link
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
