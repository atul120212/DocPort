import {
  AreaItem,
  DoctorSearchCard,
  FALLBACK_AREAS,
  FALLBACK_SPECIALTIES,
  filterFallbackDoctors,
  getFallbackDoctors,
  SpecialtyItem,
} from './fallback-catalog';

export const isPreview = process.env.NEXT_PUBLIC_DIRECTORY_MODE === 'preview';

export function getApiBaseUrl(): string {
  if (isPreview) return '';
  if (typeof window === 'undefined') {
    return (
      process.env.API_INTERNAL_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      (process.env.NODE_ENV === 'development' ? 'http://localhost:4000/api/v1' : '')
    );
  }
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    return 'http://localhost:4000/api/v1';
  }
  return '';
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const base = getApiBaseUrl();
  if (!base) {
    throw new Error('API_NOT_CONFIGURED');
  }
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  let resp: Response;
  try {
    resp = await fetch(`${base.replace(/\/$/, '')}${path}`, {
      ...options,
      signal: options.signal ?? (!options.method ? AbortSignal.timeout(10000) : undefined),
      headers,
      cache: options.next?.revalidate ? undefined : (options.cache || 'no-store'),
    });
  } catch {
    throw new Error('The service is unavailable. Please try again.');
  }
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    const msg = errBody?.error?.message || errBody?.error?.code || `HTTP_${resp.status}`;
    throw Object.assign(new Error(msg), { status: resp.status });
  }
  const contentType = resp.headers.get('content-type') || '';
  if (contentType.includes('text/calendar') || contentType.includes('text/plain')) {
    return (await resp.text()) as unknown as T;
  }
  return (await resp.json()) as T;
}

export async function fetchSpecialties(): Promise<{ items: SpecialtyItem[]; isPreview: boolean }> {
  try {
    const items = await apiFetch<SpecialtyItem[]>('/specialties', { next: { revalidate: 3600 } });
    return { items, isPreview: false };
  } catch (error) {
    if (!isPreview) throw error;
    return { items: FALLBACK_SPECIALTIES, isPreview: true };
  }
}

export async function fetchAreas(): Promise<{ items: AreaItem[]; isPreview: boolean }> {
  try {
    const items = await apiFetch<AreaItem[]>('/areas', { next: { revalidate: 3600 } });
    return { items, isPreview: false };
  } catch (error) {
    if (!isPreview) throw error;
    return { items: FALLBACK_AREAS, isPreview: true };
  }
}

export async function fetchSearchDoctors(
  params: Record<string, string | undefined>,
): Promise<{ total: number; items: DoctorSearchCard[]; isPreview: boolean }> {
  try {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    const res = await apiFetch<{ total: number; items: DoctorSearchCard[] }>(`/search?${qs.toString()}`);
    return { ...res, isPreview: false };
  } catch (error) {
    if (!isPreview) throw error;
    const items = filterFallbackDoctors(params);
    return { total: items.length, items, isPreview: true };
  }
}

export async function fetchDoctorProfile(slug: string) {
  try {
    const doc = await apiFetch<Record<string, unknown>>(`/doctors/${slug}`);
    return { data: doc, isPreview: false };
  } catch (error) {
    if (!isPreview) throw error;
    const match = getFallbackDoctors().find((d) => d.slug === slug);
    if (!match) throw Object.assign(new Error('Doctor not found'), { status: 404 });
    return {
      isPreview: true,
      data: {
        id: match.doctorId,
        name: match.name,
        slug: match.slug,
        photoUrl: match.photoUrl,
        gender: match.gender,
        qualifications: match.qualifications,
        experienceYears: match.experienceYears,
        languages: match.languages,
        bio: `Senior ${match.specialties[0]?.nameEn || 'Physician'} serving patients in ${match.clinic.areaNameEn}, Aligarh.`,
        regCouncil: 'Uttar Pradesh Medical Council',
        regNumber: 'UPMC-41201',
        verificationStatus: 'APPROVED',
        specialties: match.specialties,
        faqs: [
          {
            questionEn: 'What should I bring to my appointment?',
            answerEn: 'Please carry recent prescriptions, lab reports, and current medications.',
            questionHi: 'अपॉइंटमेंट में मुझे क्या साथ लाना चाहिए?',
            answerHi: 'कृपया पुराने पर्चे, जांच रिपोर्ट और चल रही दवाइयों की सूची साथ लाएं।',
          },
        ],
        clinics: [
          {
            doctorClinicId: match.doctorClinicId,
            fee: match.fee,
            followupFee: match.followupFee,
            slotMinutes: match.slotMinutes,
            autoAccept: match.autoAccept,
            clinic: {
              id: match.clinic.id,
              name: match.clinic.name,
              slug: match.clinic.slug,
              address: match.clinic.address,
              lat: match.clinic.lat,
              lng: match.clinic.lng,
              phone: '+919837010001',
              facilities: ['Wheelchair Access', 'Pharmacy', 'Parking'],
              area: { nameEn: match.clinic.areaNameEn, nameHi: match.clinic.areaNameHi },
            },
            weeklyRules: match.timings,
            nextAvailableSlot: match.nextAvailableSlot,
          },
        ],
        reviews: [
          {
            id: 'rev-1',
            rating: 5,
            comment: 'Very clear explanation and punctual consultation.',
            patientName: 'Amit K.',
            createdAt: new Date().toISOString(),
          },
        ],
        ratingSummary: { average: match.rating || 4.8, count: match.reviewCount },
      },
    };
  }
}

export async function fetchClinicProfile(slug: string) {
  try {
    const clinic = await apiFetch<Record<string, unknown>>(`/clinics/${slug}`);
    return { data: clinic, isPreview: false };
  } catch (error) {
    if (!isPreview) throw error;
    const docs = getFallbackDoctors();
    const match = docs.find((d) => d.clinic.slug === slug);
    if (!match) throw Object.assign(new Error('Clinic not found'), { status: 404 });
    return {
      isPreview: true,
      data: {
        ...match.clinic,
        phone: '+919837010001',
        facilities: ['Wheelchair Access', 'Pharmacy', 'Parking', 'UPI Accepted'],
        photos: [],
        area: { nameEn: match.clinic.areaNameEn, nameHi: match.clinic.areaNameHi },
        doctors: docs
          .filter((d) => d.clinic.slug === match.clinic.slug)
          .map((d) => ({
            doctorClinicId: d.doctorClinicId,
            id: d.doctorId,
            name: d.name,
            slug: d.slug,
            qualifications: d.qualifications,
            experienceYears: d.experienceYears,
            languages: d.languages,
            fee: d.fee,
            specialties: d.specialties,
            nextAvailableSlot: d.nextAvailableSlot,
          })),
      },
    };
  }
}

export async function fetchSitemapData() {
  try {
    return await apiFetch<{
      doctors: Array<{ slug: string }>;
      clinics: Array<{ slug: string }>;
      specialties: Array<{ slug: string }>;
      areas: Array<{ slug: string }>;
    }>('/sitemap-data');
  } catch (error) {
    if (!isPreview) throw error;
    const docs = getFallbackDoctors();
    return {
      doctors: docs.map((d) => ({ slug: d.slug })),
      clinics: Array.from(new Set(docs.map((d) => d.clinic.slug))).map((slug) => ({ slug })),
      specialties: FALLBACK_SPECIALTIES.map((s) => ({ slug: s.slug })),
      areas: FALLBACK_AREAS.map((a) => ({ slug: a.slug })),
    };
  }
}
