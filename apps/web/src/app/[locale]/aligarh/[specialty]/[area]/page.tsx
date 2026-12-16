import type { Metadata } from 'next';
import { DoctorCard } from '@/components/DoctorCard';
import { fetchAreas, fetchSearchDoctors, fetchSpecialties } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; specialty: string; area: string }>;
}): Promise<Metadata> {
  const { specialty, area } = await params;
  const sLabel = specialty.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const aLabel = area.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return {
    title: `${sLabel} in ${aLabel}, Aligarh | Aligarh Doctor Finder`,
    description: `Verified ${sLabel} doctors near ${aLabel}, Aligarh. Compare fees, clinic timings & book instant slots.`,
  };
}

export default async function SpecialtyAreaLandingPage({
  params,
}: {
  params: Promise<{ locale: string; specialty: string; area: string }>;
}) {
  const { locale, specialty, area } = await params;
  const loc = locale as 'en' | 'hi';
  const [{ items: specs }, { items: areas }, searchRes] = await Promise.all([
    fetchSpecialties(),
    fetchAreas(),
    fetchSearchDoctors({ specialty, area }),
  ]);

  const specObj = specs.find((s) => s.slug === specialty);
  const areaObj = areas.find((a) => a.slug === area);
  const specName = specObj ? (loc === 'hi' ? specObj.nameHi : specObj.nameEn) : specialty;
  const areaName = areaObj ? (loc === 'hi' ? areaObj.nameHi : areaObj.nameEn) : area;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          {loc === 'hi'
            ? `${areaName}, अलीगढ़ में ${specName}`
            : `${specName} in ${areaName}, Aligarh`}
        </h1>
        <p className="text-sm text-slate-600">
          {searchRes.items.length} verified doctors found in {areaName}.
        </p>
      </div>

      <div className="space-y-4">
        {searchRes.items.map((doc) => (
          <DoctorCard key={doc.doctorClinicId} doctor={doc} />
        ))}
      </div>
    </div>
  );
}
