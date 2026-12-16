import type { Metadata } from 'next';
import { DoctorCard } from '@/components/DoctorCard';
import { Link } from '@/i18n/routing';
import { fetchAreas, fetchSearchDoctors, fetchSpecialties } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; specialty: string }>;
}): Promise<Metadata> {
  const { specialty } = await params;
  const label = specialty.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return {
    title: `Best ${label} Doctors in Aligarh | Book Online`,
    description: `Compare verified ${label} doctors across Ramghat Road, Civil Lines, Center Point & AMU Medical Road in Aligarh. View fees, timings & live slots.`,
  };
}

export default async function SpecialtyLandingPage({
  params,
}: {
  params: Promise<{ locale: string; specialty: string }>;
}) {
  const { locale, specialty } = await params;
  const loc = locale as 'en' | 'hi';
  const [{ items: specs }, { items: areas }, searchRes] = await Promise.all([
    fetchSpecialties(),
    fetchAreas(),
    fetchSearchDoctors({ specialty }),
  ]);
  const specObj = specs.find((s) => s.slug === specialty);
  const specName = specObj ? (loc === 'hi' ? specObj.nameHi : specObj.nameEn) : specialty;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${specName} in Aligarh`,
    itemListElement: searchRes.items.map((d, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      item: {
        '@type': 'Physician',
        name: d.name,
        medicalSpecialty: specName,
        address: {
          '@type': 'PostalAddress',
          streetAddress: d.clinic.address,
          addressLocality: 'Aligarh',
          addressRegion: 'UP',
          addressCountry: 'IN',
        },
      },
    })),
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          {loc === 'hi' ? `अलीगढ़ में ${specName}` : `${specName} Doctors in Aligarh`}
        </h1>
        <p className="text-sm text-slate-600">
          {searchRes.items.length} verified specialists available for clinic appointments.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {areas.map((a) => (
          <Link
            key={a.id}
            href={`/aligarh/${specialty}/${a.slug}`}
            className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-emerald-400"
          >
            {loc === 'hi' ? a.nameHi : a.nameEn}
          </Link>
        ))}
      </div>

      <div className="space-y-4">
        {searchRes.items.map((doc) => (
          <DoctorCard key={doc.doctorClinicId} doctor={doc} />
        ))}
      </div>
    </div>
  );
}
