import { generateSlotsForDay, toIstDateString, addMinutes } from '@adf/shared';

export interface SpecialtyItem {
  id: string;
  nameEn: string;
  nameHi: string;
  slug: string;
  icon: string;
}

export interface AreaItem {
  id: string;
  nameEn: string;
  nameHi: string;
  slug: string;
  lat: number;
  lng: number;
}

export interface DoctorSearchCard {
  doctorId: string;
  doctorClinicId: string;
  name: string;
  slug: string;
  photoUrl?: string | null;
  gender?: string | null;
  qualifications: string[];
  experienceYears: number;
  languages: string[];
  verified: boolean;
  specialties: Array<{ id: string; name_en?: string; name_hi?: string; nameEn?: string; nameHi?: string; slug: string }>;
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
    areaNameEn: string;
    areaNameHi: string;
    areaSlug: string;
  };
  timings: Array<{ weekday: number; startTime: string; endTime: string }>;
  nextAvailableSlot: {
    startUtc: string;
    endUtc: string;
    dateIst: string;
    startIst: string;
    endIst: string;
    available: boolean;
  } | null;
  distanceKm?: number | null;
  rating?: number | null;
  reviewCount: number;
  isSponsored: boolean;
}

export const FALLBACK_SPECIALTIES: SpecialtyItem[] = [
  { id: 'sp-1', nameEn: 'General Physician', nameHi: 'सामान्य चिकित्सक', slug: 'general-physician', icon: 'stethoscope' },
  { id: 'sp-2', nameEn: 'Cardiologist', nameHi: 'हृदय रोग विशेषज्ञ', slug: 'cardiologist', icon: 'heart-pulse' },
  { id: 'sp-3', nameEn: 'Dentist', nameHi: 'दंत चिकित्सक', slug: 'dentist', icon: 'smile' },
  { id: 'sp-4', nameEn: 'Gynaecologist', nameHi: 'स्त्री रोग विशेषज्ञ', slug: 'gynaecologist', icon: 'baby' },
  { id: 'sp-5', nameEn: 'Paediatrician', nameHi: 'बाल रोग विशेषज्ञ', slug: 'paediatrician', icon: 'baby' },
  { id: 'sp-6', nameEn: 'Orthopaedic', nameHi: 'हड्डी रोग विशेषज्ञ', slug: 'orthopaedic', icon: 'bone' },
];

export const FALLBACK_AREAS: AreaItem[] = [
  { id: 'ar-1', nameEn: 'Ramghat Road', nameHi: 'रामघाट रोड', slug: 'ramghat-road', lat: 27.8924, lng: 78.0972 },
  { id: 'ar-2', nameEn: 'Civil Lines', nameHi: 'सिविल लाइन्स', slug: 'civil-lines', lat: 27.8998, lng: 78.0752 },
  { id: 'ar-3', nameEn: 'Center Point', nameHi: 'सेंटर पॉइंट', slug: 'center-point', lat: 27.8955, lng: 78.0815 },
  { id: 'ar-4', nameEn: 'Marris Road', nameHi: 'मैरिस रोड', slug: 'marris-road', lat: 27.8979, lng: 78.0861 },
  { id: 'ar-5', nameEn: 'Medical College Road', nameHi: 'मेडिकल कॉलेज रोड', slug: 'medical-college-road', lat: 27.9165, lng: 78.0825 },
  { id: 'ar-6', nameEn: 'Sir Syed Nagar', nameHi: 'सर सैयद नगर', slug: 'sir-syed-nagar', lat: 27.9122, lng: 78.0764 },
  { id: 'ar-7', nameEn: 'Sasni Gate', nameHi: 'सासनी गेट', slug: 'sasni-gate', lat: 27.8742, lng: 78.0675 },
  { id: 'ar-8', nameEn: 'Quarsi', nameHi: 'क्वार्सी', slug: 'quarsi', lat: 27.9025, lng: 78.1065 },
];

const SYMPTOM_MAP: Array<{ keys: string[]; specSlug: string }> = [
  { keys: ['fever', 'bukhar', 'cold', 'sugar', 'diabetes', 'बुखार', 'शुगर'], specSlug: 'general-physician' },
  { keys: ['chest pain', 'heart', 'seene', 'bp', 'सीने', 'दिल'], specSlug: 'cardiologist' },
  { keys: ['tooth', 'daant', 'cavity', 'दांत'], specSlug: 'dentist' },
  { keys: ['pregnancy', 'periods', 'mahila', 'गर्भावस्था'], specSlug: 'gynaecologist' },
  { keys: ['child', 'baby', 'bacche', 'vaccination', 'बच्चों'], specSlug: 'paediatrician' },
  { keys: ['knee', 'joint', 'back', 'ghutne', 'kamar', 'haddi', 'घुटने', 'कमर'], specSlug: 'orthopaedic' },
];

function nextFallbackSlot() {
  const now = new Date();
  for (let i = 0; i < 3; i++) {
    const d = toIstDateString(addMinutes(now, i * 24 * 60));
    const slots = generateSlotsForDay({
      dateIst: d,
      rules: [
        { weekday: 1, startTime: '09:30', endTime: '13:30' },
        { weekday: 2, startTime: '09:30', endTime: '13:30' },
        { weekday: 3, startTime: '09:30', endTime: '13:30' },
        { weekday: 4, startTime: '09:30', endTime: '13:30' },
        { weekday: 5, startTime: '09:30', endTime: '13:30' },
        { weekday: 6, startTime: '09:30', endTime: '13:30' },
        { weekday: 0, startTime: '10:00', endTime: '12:00' },
      ],
      exceptions: [],
      slotMinutes: 15,
      bufferMinutes: 5,
      minNoticeMinutes: 30,
      advanceDays: 14,
      maxPerDay: 30,
      occupied: [],
      nowUtc: now,
    });
    if (slots[0]) return slots[0];
  }
  return null;
}

const RAW_FALLBACK_DOCTORS: Array<Omit<DoctorSearchCard, 'nextAvailableSlot' | 'timings'>> = [
  {
    doctorId: '11111111-1111-4111-8111-111111111101',
    doctorClinicId: '22222222-2222-4222-8222-222222222201',
    name: 'Dr. Arvind Kumar Sharma',
    slug: 'dr-arvind-kumar-sharma-aligarh',
    gender: 'male',
    qualifications: ['MBBS', 'MD (Medicine)'],
    experienceYears: 18,
    languages: ['Hindi', 'English'],
    verified: true,
    specialties: [FALLBACK_SPECIALTIES[0]],
    fee: 400,
    followupFee: 250,
    slotMinutes: 15,
    autoAccept: true,
    clinic: {
      id: 'cl-1',
      name: 'Ramghat Multispeciality Clinic',
      slug: 'ramghat-multispeciality-clinic',
      address: 'Plot 14, Near Kishanpur Tiraha, Ramghat Road, Aligarh 202001',
      lat: 27.8931,
      lng: 78.0968,
      areaNameEn: 'Ramghat Road',
      areaNameHi: 'रामघाट रोड',
      areaSlug: 'ramghat-road',
    },
    rating: 4.8,
    reviewCount: 42,
    isSponsored: true,
  },
  {
    doctorId: '11111111-1111-4111-8111-111111111102',
    doctorClinicId: '22222222-2222-4222-8222-222222222202',
    name: 'Dr. Farhan Ahmad Khan',
    slug: 'dr-farhan-ahmad-khan-aligarh',
    gender: 'male',
    qualifications: ['MBBS', 'MD', 'DM (Cardiology)'],
    experienceYears: 15,
    languages: ['Hindi', 'English', 'Urdu'],
    verified: true,
    specialties: [FALLBACK_SPECIALTIES[1]],
    fee: 800,
    followupFee: 600,
    slotMinutes: 15,
    autoAccept: true,
    clinic: {
      id: 'cl-2',
      name: 'Civil Lines Heart & Health Centre',
      slug: 'civil-lines-heart-health-centre',
      address: '22 Morris Villa Lane, Civil Lines, Aligarh 202001',
      lat: 27.9001,
      lng: 78.0749,
      areaNameEn: 'Civil Lines',
      areaNameHi: 'सिविल लाइन्स',
      areaSlug: 'civil-lines',
    },
    rating: 4.9,
    reviewCount: 64,
    isSponsored: true,
  },
  {
    doctorId: '11111111-1111-4111-8111-111111111103',
    doctorClinicId: '22222222-2222-4222-8222-222222222203',
    name: 'Dr. Priya Varshney',
    slug: 'dr-priya-varshney-aligarh',
    gender: 'female',
    qualifications: ['BDS', 'MDS (Prosthodontics)'],
    experienceYears: 10,
    languages: ['Hindi', 'English'],
    verified: true,
    specialties: [FALLBACK_SPECIALTIES[2]],
    fee: 350,
    followupFee: 200,
    slotMinutes: 15,
    autoAccept: true,
    clinic: {
      id: 'cl-3',
      name: 'Center Point Dental & Ortho Care',
      slug: 'center-point-dental-ortho-care',
      address: '2nd Floor, Samad Road Crossing, Center Point, Aligarh 202001',
      lat: 27.8958,
      lng: 78.0819,
      areaNameEn: 'Center Point',
      areaNameHi: 'सेंटर पॉइंट',
      areaSlug: 'center-point',
    },
    rating: 4.7,
    reviewCount: 31,
    isSponsored: false,
  },
  {
    doctorId: '11111111-1111-4111-8111-111111111104',
    doctorClinicId: '22222222-2222-4222-8222-222222222204',
    name: 'Dr. Ritu Maheshwari',
    slug: 'dr-ritu-maheshwari-aligarh',
    gender: 'female',
    qualifications: ['MBBS', 'MS (Obstetrics & Gynaecology)'],
    experienceYears: 14,
    languages: ['Hindi', 'English'],
    verified: true,
    specialties: [FALLBACK_SPECIALTIES[3]],
    fee: 600,
    followupFee: 400,
    slotMinutes: 15,
    autoAccept: true,
    clinic: {
      id: 'cl-4',
      name: 'Marris Road Mother & Child Clinic',
      slug: 'marris-road-mother-child-clinic',
      address: '48 Marris Road, Near Abdullah College, Aligarh 202001',
      lat: 27.8984,
      lng: 78.0865,
      areaNameEn: 'Marris Road',
      areaNameHi: 'मैरिस रोड',
      areaSlug: 'marris-road',
    },
    rating: 4.8,
    reviewCount: 28,
    isSponsored: false,
  },
  {
    doctorId: '11111111-1111-4111-8111-111111111105',
    doctorClinicId: '22222222-2222-4222-8222-222222222205',
    name: 'Dr. Mohammad Tariq Siddiqui',
    slug: 'dr-mohammad-tariq-siddiqui-aligarh',
    gender: 'male',
    qualifications: ['MBBS', 'MD (Paediatrics)'],
    experienceYears: 12,
    languages: ['Hindi', 'English', 'Urdu'],
    verified: true,
    specialties: [FALLBACK_SPECIALTIES[4]],
    fee: 500,
    followupFee: 300,
    slotMinutes: 15,
    autoAccept: true,
    clinic: {
      id: 'cl-4',
      name: 'Marris Road Mother & Child Clinic',
      slug: 'marris-road-mother-child-clinic',
      address: '48 Marris Road, Near Abdullah College, Aligarh 202001',
      lat: 27.8984,
      lng: 78.0865,
      areaNameEn: 'Marris Road',
      areaNameHi: 'मैरिस रोड',
      areaSlug: 'marris-road',
    },
    rating: 4.6,
    reviewCount: 19,
    isSponsored: false,
  },
  {
    doctorId: '11111111-1111-4111-8111-111111111106',
    doctorClinicId: '22222222-2222-4222-8222-222222222206',
    name: 'Dr. Vivek Pratap Singh',
    slug: 'dr-vivek-pratap-singh-aligarh',
    gender: 'male',
    qualifications: ['MBBS', 'MS (Orthopaedics)'],
    experienceYears: 16,
    languages: ['Hindi', 'English'],
    verified: true,
    specialties: [FALLBACK_SPECIALTIES[5]],
    fee: 600,
    followupFee: 400,
    slotMinutes: 15,
    autoAccept: true,
    clinic: {
      id: 'cl-5',
      name: 'AMU Gate Medical & Bone Care',
      slug: 'amu-gate-medical-bone-care',
      address: 'Medical College Road, Sir Syed Nagar Crossing, Aligarh 202002',
      lat: 27.9158,
      lng: 78.0819,
      areaNameEn: 'Medical College Road',
      areaNameHi: 'मेडिकल कॉलेज रोड',
      areaSlug: 'medical-college-road',
    },
    rating: 4.7,
    reviewCount: 35,
    isSponsored: false,
  },
];

export function getFallbackDoctors(): DoctorSearchCard[] {
  const nextSlot = nextFallbackSlot();
  return RAW_FALLBACK_DOCTORS.map((d) => ({
    ...d,
    timings: [
      { weekday: 1, startTime: '09:30', endTime: '13:30' },
      { weekday: 1, startTime: '17:00', endTime: '20:00' },
    ],
    nextAvailableSlot: nextSlot,
  }));
}

export function filterFallbackDoctors(params: Record<string, string | undefined>): DoctorSearchCard[] {
  const all = getFallbackDoctors();
  const q = params.q?.toLowerCase().trim();
  let matchedSymSpec: string | undefined;
  if (q) {
    matchedSymSpec = SYMPTOM_MAP.find((s) => s.keys.some((k) => q.includes(k)))?.specSlug;
  }

  return all.filter((doc) => {
    if (params.specialty && !doc.specialties.some((s) => s.slug === params.specialty)) return false;
    if (params.area && doc.clinic.areaSlug !== params.area) return false;
    if (params.gender && doc.gender !== params.gender) return false;
    if (params.maxFee && doc.fee > Number(params.maxFee)) return false;
    if (params.minExperience && doc.experienceYears < Number(params.minExperience)) return false;
    if (q) {
      const hay = `${doc.name} ${doc.qualifications.join(' ')} ${doc.clinic.name} ${doc.clinic.areaNameEn} ${doc.specialties.map((s) => s.nameEn || s.name_en || '').join(' ')}`.toLowerCase();
      const specHit = matchedSymSpec && doc.specialties.some((s) => s.slug === matchedSymSpec);
      if (!hay.includes(q) && !specHit) return false;
    }
    return true;
  });
}
