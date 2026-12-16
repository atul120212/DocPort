'use client';

import { useState } from 'react';
import { useRouter } from '@/i18n/routing';
import { GeneratedSlot } from '@adf/shared';
import { SlotPicker } from './SlotPicker';
import { LeafletMap } from './LeafletMap';
import { BadgeCheck, CalendarCheck2, Languages, MapPin, Navigation, Star } from 'lucide-react';
import { Link } from '@/i18n/routing';

interface DoctorClinicBinding {
  doctorClinicId: string;
  fee: number;
  followupFee?: number | null;
  slotMinutes: number;
  autoAccept: boolean;
  clinic: {
    id: string;
    name: string;
    slug: string;
    address: string;
    lat: number;
    lng: number;
    phone: string;
    facilities: string[];
    area?: { nameEn: string; nameHi: string };
  };
  weeklyRules: Array<{ weekday: number; startTime: string; endTime: string }>;
  nextAvailableSlot: GeneratedSlot | null;
}

export function DoctorProfileClient({
  doctor,
  locale,
}: {
  doctor: {
    id: string;
    name: string;
    slug: string;
    photoUrl?: string | null;
    qualifications: string[];
    experienceYears: number;
    languages: string[];
    bio?: string | null;
    regCouncil: string;
    regNumber: string;
    specialties: Array<{ nameEn?: string; name_en?: string; nameHi?: string; name_hi?: string }>;
    clinics: DoctorClinicBinding[];
    reviews: Array<{ id: string; rating: number; comment?: string; doctorReply?: string; patientName: string }>;
    faqs: Array<{ questionEn: string; answerEn: string; questionHi?: string; answerHi?: string }>;
    ratingSummary: { average: number | null; count: number };
  };
  locale: 'en' | 'hi';
}) {
  const router = useRouter();
  const [activeClinicIdx, setActiveClinicIdx] = useState(0);
  const activeBinding = doctor.clinics[activeClinicIdx] || doctor.clinics[0];
  const [selectedSlot, setSelectedSlot] = useState<GeneratedSlot | null>(null);

  const handleBookClick = () => {
    if (!activeBinding) return;
    const qs = new URLSearchParams({ slug: doctor.slug });
    if (selectedSlot) {
      qs.set('slotStartUtc', selectedSlot.startUtc);
    }
    router.push(`/book/${activeBinding.doctorClinicId}?${qs.toString()}`);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:pb-10 space-y-6">
      {/* Top Doctor Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-4">
            <div className="h-20 w-20 shrink-0 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-2xl font-bold text-emerald-700">
              {doctor.photoUrl ? (
                <img src={doctor.photoUrl} alt={doctor.name} loading="lazy" className="h-full w-full rounded-2xl object-cover" />
              ) : (
                doctor.name.replace('Dr. ', '').slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold text-slate-900">{doctor.name}</h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-xs font-semibold text-emerald-800">
                  <BadgeCheck className="h-4 w-4" />
                  Verified ({doctor.regCouncil}: {doctor.regNumber})
                </span>
              </div>
              <p className="text-sm font-semibold text-emerald-800">
                {doctor.specialties
                  .map((s) => (locale === 'hi' ? s.nameHi || s.name_hi : s.nameEn || s.name_en))
                  .join(', ')}
              </p>
              <p className="text-sm text-slate-600">
                {doctor.qualifications.join(', ')} · {doctor.experienceYears} years experience
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Languages className="h-4 w-4" />
                  {doctor.languages.join(', ')}
                </span>
                {doctor.ratingSummary.average !== null && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                    {doctor.ratingSummary.average} ({doctor.ratingSummary.count} verified reviews)
                  </span>
                )}
              </div>
            </div>
          </div>

          {activeBinding && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-left sm:text-right">
              <p className="text-xs text-emerald-800 font-medium">Consultation Fee</p>
              <p className="text-2xl font-extrabold text-emerald-950">₹{activeBinding.fee}</p>
              {activeBinding.followupFee != null && (
                <p className="text-xs text-emerald-800">Follow-up: ₹{activeBinding.followupFee}</p>
              )}
            </div>
          )}
        </div>
        {doctor.bio && <p className="mt-4 text-sm text-slate-700 leading-relaxed">{doctor.bio}</p>}
      </section>

      {/* Clinic Details + Live Slot Picker */}
      {activeBinding && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              {doctor.clinics.length > 1 && (
                <div className="flex gap-2">
                  {doctor.clinics.map((c, idx) => (
                    <button
                      key={c.doctorClinicId}
                      type="button"
                      onClick={() => setActiveClinicIdx(idx)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        idx === activeClinicIdx ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {c.clinic.name}
                    </button>
                  ))}
                </div>
              )}

              <h2 className="text-lg font-bold text-slate-900">
                <Link href={`/clinic/${activeBinding.clinic.slug}`} className="hover:text-emerald-700">
                  {activeBinding.clinic.name}
                </Link>
              </h2>
              <p className="text-sm text-slate-600 flex items-start gap-2">
                <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{activeBinding.clinic.address}</span>
              </p>

              <div className="flex flex-wrap gap-1.5">
                {activeBinding.clinic.facilities.map((f) => (
                  <span key={f} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">
                    {f}
                  </span>
                ))}
              </div>

              <LeafletMap
                pins={[
                  {
                    id: activeBinding.clinic.id,
                    title: activeBinding.clinic.name,
                    subtitle: activeBinding.clinic.address,
                    lat: activeBinding.clinic.lat,
                    lng: activeBinding.clinic.lng,
                  },
                ]}
                heightClass="h-56"
              />

              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${activeBinding.clinic.lat},${activeBinding.clinic.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Navigation className="h-4 w-4" />
                Get Directions on Google Maps
              </a>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">Select Appointment Time (IST)</h2>
                <span className="text-xs font-medium text-slate-500">
                  {activeBinding.autoAccept ? 'Instant confirmation' : 'Doctor confirmation'}
                </span>
              </div>

              <SlotPicker
                doctorId={doctor.id}
                doctorClinicId={activeBinding.doctorClinicId}
                selectedStartUtc={selectedSlot?.startUtc}
                onSelectSlot={(s) => setSelectedSlot(s)}
              />

              <button
                type="button"
                onClick={handleBookClick}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-base font-bold text-white hover:bg-emerald-700"
              >
                <CalendarCheck2 className="h-5 w-5" />
                {selectedSlot
                  ? `Book ${selectedSlot.dateIst} at ${selectedSlot.startIst} (₹${activeBinding.fee})`
                  : `Book Appointment (₹${activeBinding.fee})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Patient Reviews */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Verified Visit Reviews ({doctor.reviews.length})
        </h2>
        {doctor.reviews.length === 0 ? (
          <p className="text-sm text-slate-500">No reviews yet. Reviews appear after completed visits.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {doctor.reviews.map((rev) => (
              <div key={rev.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{rev.patientName}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                    {rev.rating}/5
                  </span>
                </div>
                {rev.comment && <p className="text-sm text-slate-700">{rev.comment}</p>}
                {rev.doctorReply && (
                  <p className="rounded-lg bg-white p-2 text-xs text-slate-600 border border-slate-200">
                    <strong>Doctor reply:</strong> {rev.doctorReply}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* FAQs */}
      {doctor.faqs.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {doctor.faqs.map((f, i) => (
              <div key={i} className="rounded-xl bg-slate-50 p-3.5">
                <p className="text-sm font-bold text-slate-900">
                  {locale === 'hi' && f.questionHi ? f.questionHi : f.questionEn}
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  {locale === 'hi' && f.answerHi ? f.answerHi : f.answerEn}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sticky Bottom Bar on Mobile */}
      {activeBinding && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 backdrop-blur sm:hidden">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">Fee</p>
              <p className="text-lg font-extrabold text-slate-900">₹{activeBinding.fee}</p>
            </div>
            <button
              type="button"
              onClick={handleBookClick}
              className="min-h-[48px] flex-1 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white"
            >
              Book Appointment
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
