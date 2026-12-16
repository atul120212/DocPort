import type { Metadata } from 'next';
import { DoctorProfileClient } from '@/components/DoctorProfileClient';
import { fetchDoctorProfile } from '@/lib/api';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { data } = await fetchDoctorProfile(slug);
  const name = String(data.name || 'Doctor');
  return {
    title: `${name} - Aligarh | Book Appointment`,
    description: `Book online clinic appointment with ${name} in Aligarh. View qualifications, fees, timings & verified patient reviews.`,
  };
}

export default async function DoctorProfilePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const { data, isPreview } = await fetchDoctorProfile(slug);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doc = data as any;

  const physicianSchema = {
    '@context': 'https://schema.org',
    '@type': 'Physician',
    name: doc.name,
    medicalSpecialty: (doc.specialties || []).map((s: { nameEn?: string; name_en?: string }) => s.nameEn || s.name_en),
    address: doc.clinics?.[0]?.clinic
      ? {
          '@type': 'PostalAddress',
          streetAddress: doc.clinics[0].clinic.address,
          addressLocality: 'Aligarh',
          addressRegion: 'UP',
          addressCountry: 'IN',
        }
      : undefined,
  };

  const faqSchema =
    doc.faqs?.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: doc.faqs.map((f: { questionEn: string; answerEn: string }) => ({
            '@type': 'Question',
            name: f.questionEn,
            acceptedAnswer: { '@type': 'Answer', text: f.answerEn },
          })),
        }
      : null;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(physicianSchema) }}
      />
      {faqSchema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
        />
      )}
      {isPreview && (
        <div className="bg-sky-50 border-b border-sky-200 px-4 py-2 text-center text-xs text-sky-900">
          Preview profile mode active. Connect NEXT_PUBLIC_API_URL for live slots & booking.
        </div>
      )}
      <DoctorProfileClient doctor={doc} locale={locale as 'en' | 'hi'} />
    </>
  );
}
