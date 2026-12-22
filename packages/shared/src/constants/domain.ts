export const USER_ROLES = [
  'PATIENT',
  'DOCTOR',
  'CLINIC_ADMIN',
  'RECEPTIONIST',
  'PLATFORM_ADMIN',
  'SUPPORT_AGENT',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ORG_TYPES = ['solo', 'clinic', 'hospital'] as const;
export type OrgType = (typeof ORG_TYPES)[number];

export const MEMBERSHIP_ROLES = ['owner', 'admin', 'receptionist', 'doctor'] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

export const VERIFICATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const APPOINTMENT_MODES = ['clinic', 'video', 'home'] as const;
export type AppointmentMode = (typeof APPOINTMENT_MODES)[number];

export const APPOINTMENT_SOURCES = ['web', 'walkin', 'phone', 'admin'] as const;
export type AppointmentSource = (typeof APPOINTMENT_SOURCES)[number];

export const APPOINTMENT_STATUSES = [
  'HELD',
  'PENDING_DOCTOR_ACCEPT',
  'CONFIRMED',
  'CHECKED_IN',
  'IN_CONSULTATION',
  'COMPLETED',
  'CANCELLED_BY_PATIENT',
  'CANCELLED_BY_DOCTOR',
  'CANCELLED_BY_ADMIN',
  'EXPIRED',
  'NO_SHOW',
  'RESCHEDULED',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const ACTIVE_SLOT_STATUSES: readonly AppointmentStatus[] = [
  'HELD',
  'PENDING_DOCTOR_ACCEPT',
  'CONFIRMED',
  'CHECKED_IN',
  'IN_CONSULTATION',
  'COMPLETED',
] as const;

export const ALLOWED_APPOINTMENT_TRANSITIONS: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  HELD: ['CONFIRMED', 'PENDING_DOCTOR_ACCEPT', 'EXPIRED', 'CANCELLED_BY_PATIENT', 'CANCELLED_BY_ADMIN'],
  PENDING_DOCTOR_ACCEPT: [
    'CONFIRMED',
    'CANCELLED_BY_DOCTOR',
    'CANCELLED_BY_PATIENT',
    'CANCELLED_BY_ADMIN',
    'EXPIRED',
  ],
  CONFIRMED: [
    'CHECKED_IN',
    'IN_CONSULTATION',
    'COMPLETED',
    'CANCELLED_BY_PATIENT',
    'CANCELLED_BY_DOCTOR',
    'CANCELLED_BY_ADMIN',
    'RESCHEDULED',
    'NO_SHOW',
  ],
  CHECKED_IN: ['IN_CONSULTATION', 'COMPLETED', 'NO_SHOW', 'CANCELLED_BY_DOCTOR', 'CANCELLED_BY_ADMIN'],
  IN_CONSULTATION: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED_BY_PATIENT: [],
  CANCELLED_BY_DOCTOR: [],
  CANCELLED_BY_ADMIN: [],
  EXPIRED: [],
  NO_SHOW: [],
  RESCHEDULED: [],
};

export const REVIEW_STATUSES = ['APPROVED', 'PENDING', 'HIDDEN'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const NOTIFICATION_CHANNELS = ['whatsapp', 'sms', 'email', 'push'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const CONSENT_PURPOSES = [
  'BOOKING_PROCESSING',
  'MARKETING_REMINDERS',
  'PROFILE_DATA_STORAGE',
] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

export const DEFAULT_POLICY = {
  cancelWindowMinutes: 120,
  rescheduleWindowMinutes: 120,
  maxReschedules: 2,
  defaultAdvanceDays: 14,
  defaultMinNoticeMinutes: 30,
  holdTtlMinutes: 10,
} as const;

export const MAX_SPONSORED_RESULTS = 2;
export const MIN_RATING_REVIEW_COUNT = 3;
export const CURRENT_PRIVACY_VERSION = '2026-02';

export const MEDICAL_DISCLAIMER = {
  en: 'Aligarh Doctor Finder only helps you discover verified clinics and book appointments. We do not provide medical advice, diagnosis, or emergency care. In an emergency, call 108 or visit the nearest hospital immediately.',
  hi: 'अलीगढ़ डॉक्टर फाइंडर केवल सत्यापित क्लीनिक खोजने और अपॉइंटमेंट बुक करने में मदद करता है। हम चिकित्सा सलाह, निदान या आपातकालीन सेवा प्रदान नहीं करते हैं। किसी भी आपात स्थिति में तुरंत 108 पर कॉल करें या निकटतम अस्पताल जाएं।',
} as const;

export const ALIGARH_HELPLINES = [
  {
    id: 'ambulance-108',
    category: 'ambulance',
    nameEn: 'UP Emergency Ambulance (108)',
    nameHi: 'यूपी आपातकालीन एम्बुलेंस (108)',
    phone: '108',
    addressEn: 'All Aligarh District (24x7 Free Service)',
    addressHi: 'संपूर्ण अलीगढ़ जिला (24x7 निःशुल्क सेवा)',
  },
  {
    id: 'ambulance-102',
    category: 'ambulance',
    nameEn: 'Maternal & Child Ambulance (102)',
    nameHi: 'मातृ एवं शिशु एम्बुलेंस (102)',
    phone: '102',
    addressEn: 'All Aligarh District (24x7)',
    addressHi: 'संपूर्ण अलीगढ़ जिला (24x7)',
  },
  {
    id: 'jnmc-amu',
    category: 'hospital',
    nameEn: 'JNMC Medical College Emergency (AMU)',
    nameHi: 'जेएनएमसी मेडिकल कॉलेज इमरजेंसी (एएमयू)',
    phone: '0571-2720336',
    addressEn: 'Medical Road, AMU Campus, Aligarh 202002',
    addressHi: 'मेडिकल रोड, एएमयू कैंपस, अलीगढ़ 202002',
  },
  {
    id: 'malkhan-singh',
    category: 'hospital',
    nameEn: 'Pandit Deendayal / Malkhan Singh District Hospital',
    nameHi: 'मलखान सिंह जिला अस्पताल (आपातकालीन)',
    phone: '0571-2400142',
    addressEn: 'Ramghat Road / Civil Lines, Aligarh',
    addressHi: 'रामघाट रोड / सिविल लाइन्स, अलीगढ़',
  },
  {
    id: 'blood-bank-jnmc',
    category: 'blood_bank',
    nameEn: 'JNMC Blood Bank, Aligarh',
    nameHi: 'जेएनएमसी ब्लड बैंक, अलीगढ़',
    phone: '0571-2720023',
    addressEn: 'Medical College Road, Aligarh',
    addressHi: 'मेडिकल कॉलेज रोड, अलीगढ़',
  },
  {
    id: 'police-112',
    category: 'emergency',
    nameEn: 'UP Police / Integrated Emergency (112)',
    nameHi: 'यूपी पुलिस / एकीकृत आपातकालीन सेवा (112)',
    phone: '112',
    addressEn: '24x7 District Control Room',
    addressHi: '24x7 जिला नियंत्रण कक्ष',
  },
  {
    id: 'women-1090',
    category: 'emergency',
    nameEn: 'Women Power Helpline (1090)',
    nameHi: 'महिला हेल्पलाइन (1090)',
    phone: '1090',
    addressEn: '24x7 Support',
    addressHi: '24x7 सहायता',
  },
] as const;
