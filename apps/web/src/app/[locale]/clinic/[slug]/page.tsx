import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ClinicMap } from '@/components/DeferredMap';
import { Link } from '@/i18n/routing';
import { fetchClinicProfile } from '@/lib/api';
import { BadgeCheck, Calendar, MapPin, Navigation, Phone } from 'lucide-react';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { data } = await fetchClinicProfile(slug).catch(handleProfileError);
  return {
    title: `${data.name || 'Clinic'} - Aligarh | Doctors & Timings`,
    description: `View doctors, consultation fees, facilities & directions for ${data.name || 'Clinic'} in Aligarh.`,
  };
}

export default async function ClinicProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { data } = await fetchClinicProfile(slug).catch(handleProfileError);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clinic = data as any;

  const clinicSchema = {
    '@context': 'https://schema.org',
    '@type': 'MedicalClinic',
    name: clinic.name,
    address: {
      '@type': 'PostalAddress',
      streetAddress: clinic.address,
      addressLocality: 'Aligarh',
      addressRegion: 'UP',
      addressCountry: 'IN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: clinic.lat,
      longitude: clinic.lng,
    },
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(clinicSchema) }}
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{clinic.name}</h1>
        <p className="text-sm text-slate-700 flex items-center gap-2">
          <MapPin className="h-4 w-4 text-emerald-600" />
          {clinic.address}
        </p>
        <p className="text-sm text-slate-700 flex items-center gap-2">
          <Phone className="h-4 w-4 text-emerald-600" />
          {clinic.phone}
        </p>
        <div className="flex flex-wrap gap-2">
          {(clinic.facilities || []).map((f: string) => (
            <span key={f} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              {f}
            </span>
          ))}
        </div>

        <ClinicMap
          pins={[
            {
              id: clinic.id,
              title: clinic.name,
              subtitle: clinic.address,
              lat: clinic.lat,
              lng: clinic.lng,
            },
          ]}
          heightClass="h-64"
        />

        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${clinic.lat},${clinic.lng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Navigation className="h-4 w-4" />
          Get Directions
        </a>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold text-slate-900">
          Doctors at {clinic.name} ({(clinic.doctors || []).length})
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {(clinic.doctors || []).map((doc: any) => (
            <div key={doc.doctorClinicId} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link href={`/doctor/${doc.slug}`} className="text-lg font-bold text-slate-900 hover:text-emerald-700">
                    {doc.name}
                  </Link>
                  <p className="text-xs text-slate-600">
                    {(doc.qualifications || []).join(', ')} · {doc.experienceYears} yrs exp
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  <BadgeCheck className="h-3.5 w-3.5" /> Verified
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="font-bold text-slate-900">Fee: ₹{doc.fee}</span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <Calendar className="h-3.5 w-3.5" />
                  {doc.nextAvailableSlot
                    ? `${doc.nextAvailableSlot.dateIst} ${doc.nextAvailableSlot.startIst}`
                    : 'See calendar'}
                </span>
              </div>
              <Link
                href={`/book/${doc.doctorClinicId}?slug=${doc.slug}`}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Book Appointment
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function handleProfileError(error: unknown): never {
  if ((error as { status?: number })?.status === 404) notFound();
  throw error;
}
