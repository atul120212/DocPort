import '../db/load-env';
import * as argon2 from 'argon2';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { addMinutes, buildPolicySnapshot, istDateTimeToUtc, toIstDateString } from '../shared';
import { isSupabaseHost } from '../shared/postgres';
import { buildPgPoolConfig } from '../db/pg-ssl';
import * as schema from '../db/schema';

const ALIGARH_AREAS = [
  { nameEn: 'Ramghat Road', nameHi: 'रामघाट रोड', slug: 'ramghat-road', lat: 27.8924, lng: 78.0972 },
  { nameEn: 'Civil Lines', nameHi: 'सिविल लाइन्स', slug: 'civil-lines', lat: 27.8998, lng: 78.0752 },
  { nameEn: 'Center Point', nameHi: 'सेंटर पॉइंट', slug: 'center-point', lat: 27.8955, lng: 78.0815 },
  { nameEn: 'Marris Road', nameHi: 'मैरिस रोड', slug: 'marris-road', lat: 27.8979, lng: 78.0861 },
  { nameEn: 'Medical College Road', nameHi: 'मेडिकल कॉलेज रोड', slug: 'medical-college-road', lat: 27.9165, lng: 78.0825 },
  { nameEn: 'Sir Syed Nagar', nameHi: 'सर सैयद नगर', slug: 'sir-syed-nagar', lat: 27.9122, lng: 78.0764 },
  { nameEn: 'Sasni Gate', nameHi: 'सासनी गेट', slug: 'sasni-gate', lat: 27.8742, lng: 78.0675 },
  { nameEn: 'Quarsi', nameHi: 'क्वार्सी', slug: 'quarsi', lat: 27.9025, lng: 78.1065 },
];

const SPECIALTIES_DATA = [
  { nameEn: 'General Physician', nameHi: 'सामान्य चिकित्सक', slug: 'general-physician', icon: 'stethoscope' },
  { nameEn: 'Cardiologist', nameHi: 'हृदय रोग विशेषज्ञ', slug: 'cardiologist', icon: 'heart-pulse' },
  { nameEn: 'Dentist', nameHi: 'दंत चिकित्सक', slug: 'dentist', icon: 'smile' },
  { nameEn: 'Gynaecologist', nameHi: 'स्त्री रोग विशेषज्ञ', slug: 'gynaecologist', icon: 'baby' },
  { nameEn: 'Paediatrician', nameHi: 'बाल रोग विशेषज्ञ', slug: 'paediatrician', icon: 'baby' },
  { nameEn: 'Orthopaedic', nameHi: 'हड्डी रोग विशेषज्ञ', slug: 'orthopaedic', icon: 'bone' },
];

const CLINICS_DATA = [
  {
    name: 'Ramghat Multispeciality Clinic',
    slug: 'ramghat-multispeciality-clinic',
    address: 'Plot 14, Near Kishanpur Tiraha, Ramghat Road, Aligarh 202001',
    areaSlug: 'ramghat-road',
    lat: 27.8931,
    lng: 78.0968,
    phone: '+919837010001',
    whatsappNumber: '+919837010001',
    facilities: ['Wheelchair Access', 'Pharmacy', 'ECG', 'Parking'],
  },
  {
    name: 'Civil Lines Heart & Health Centre',
    slug: 'civil-lines-heart-health-centre',
    address: '22 Morris Villa Lane, Civil Lines, Aligarh 202001',
    areaSlug: 'civil-lines',
    lat: 27.9001,
    lng: 78.0749,
    phone: '+919837010002',
    whatsappNumber: '+919837010002',
    facilities: ['Echo & TMT', 'AC Waiting Area', 'Pathology Collection', 'Digital X-Ray'],
  },
  {
    name: 'Center Point Dental & Ortho Care',
    slug: 'center-point-dental-ortho-care',
    address: '2nd Floor, Samad Road Crossing, Center Point, Aligarh 202001',
    areaSlug: 'center-point',
    lat: 27.8958,
    lng: 78.0819,
    phone: '+919837010003',
    whatsappNumber: '+919837010003',
    facilities: ['Dental X-Ray', 'Physiotherapy', 'Elevator', 'UPI Accepted'],
  },
  {
    name: 'Marris Road Mother & Child Clinic',
    slug: 'marris-road-mother-child-clinic',
    address: '48 Marris Road, Near Abdullah College, Aligarh 202001',
    areaSlug: 'marris-road',
    lat: 27.8984,
    lng: 78.0865,
    phone: '+919837010004',
    whatsappNumber: '+919837010004',
    facilities: ['Vaccination Room', 'Ultrasound', 'Baby Feeding Room', 'Pharmacy'],
  },
  {
    name: 'AMU Gate Medical & Bone Care',
    slug: 'amu-gate-medical-bone-care',
    address: 'Medical College Road, Sir Syed Nagar Crossing, Aligarh 202002',
    areaSlug: 'medical-college-road',
    lat: 27.9158,
    lng: 78.0819,
    phone: '+919837010005',
    whatsappNumber: '+919837010005',
    facilities: ['Plaster Room', 'Lab Sample Drop', 'Wheelchair Access', 'Parking'],
  },
];

const DOCTORS_DATA = [
  { name: 'Dr. Arvind Kumar Sharma', gender: 'male', qual: ['MBBS', 'MD (Medicine)'], exp: 18, spec: 'general-physician', fee: 400, clinicIdx: 0, langs: ['Hindi', 'English'], reg: 'UPMC-41201', autoAccept: true },
  { name: 'Dr. Farhan Ahmad Khan', gender: 'male', qual: ['MBBS', 'MD', 'DM (Cardiology)'], exp: 15, spec: 'cardiologist', fee: 800, clinicIdx: 1, langs: ['Hindi', 'English', 'Urdu'], reg: 'UPMC-44890', autoAccept: true },
  { name: 'Dr. Priya Varshney', gender: 'female', qual: ['BDS', 'MDS (Prosthodontics)'], exp: 10, spec: 'dentist', fee: 350, clinicIdx: 2, langs: ['Hindi', 'English'], reg: 'UPDC-18922', autoAccept: true },
  { name: 'Dr. Ritu Maheshwari', gender: 'female', qual: ['MBBS', 'MS (Obstetrics & Gynaecology)'], exp: 14, spec: 'gynaecologist', fee: 600, clinicIdx: 3, langs: ['Hindi', 'English'], reg: 'UPMC-39011', autoAccept: true },
  { name: 'Dr. Mohammad Tariq Siddiqui', gender: 'male', qual: ['MBBS', 'MD (Paediatrics)'], exp: 12, spec: 'paediatrician', fee: 500, clinicIdx: 3, langs: ['Hindi', 'English', 'Urdu'], reg: 'UPMC-50112', autoAccept: true },
  { name: 'Dr. Vivek Pratap Singh', gender: 'male', qual: ['MBBS', 'MS (Orthopaedics)'], exp: 16, spec: 'orthopaedic', fee: 600, clinicIdx: 4, langs: ['Hindi', 'English'], reg: 'UPMC-42319', autoAccept: true },
  { name: 'Dr. Neha Gupta', gender: 'female', qual: ['MBBS', 'MD (General Medicine)'], exp: 9, spec: 'general-physician', fee: 350, clinicIdx: 1, langs: ['Hindi', 'English'], reg: 'UPMC-61204', autoAccept: false },
  { name: 'Dr. Sanjay Agrawal', gender: 'male', qual: ['MBBS', 'MD', 'DNB (Cardiology)'], exp: 21, spec: 'cardiologist', fee: 900, clinicIdx: 0, langs: ['Hindi', 'English'], reg: 'UPMC-31098', autoAccept: true },
  { name: 'Dr.Zainab Fatima', gender: 'female', qual: ['BDS', 'MDS (Orthodontics)'], exp: 8, spec: 'dentist', fee: 400, clinicIdx: 2, langs: ['Hindi', 'English', 'Urdu'], reg: 'UPDC-21409', autoAccept: true },
  { name: 'Dr. Anjali Bansal', gender: 'female', qual: ['MBBS', 'DGO'], exp: 11, spec: 'gynaecologist', fee: 500, clinicIdx: 0, langs: ['Hindi', 'English'], reg: 'UPMC-49821', autoAccept: true },
  { name: 'Dr. Rajeshwar Dayal', gender: 'male', qual: ['MBBS', 'DCH', 'MD (Paediatrics)'], exp: 24, spec: 'paediatrician', fee: 550, clinicIdx: 4, langs: ['Hindi', 'English'], reg: 'UPMC-27812', autoAccept: true },
  { name: 'Dr. Rohit Jain', gender: 'male', qual: ['MBBS', 'DNB (Orthopaedics)'], exp: 11, spec: 'orthopaedic', fee: 550, clinicIdx: 2, langs: ['Hindi', 'English'], reg: 'UPMC-55601', autoAccept: false },
  { name: 'Dr. Imran Qureshi', gender: 'male', qual: ['MBBS', 'MD (Medicine)'], exp: 13, spec: 'general-physician', fee: 400, clinicIdx: 4, langs: ['Hindi', 'English', 'Urdu'], reg: 'UPMC-47730', autoAccept: true },
  { name: 'Dr. Shalini Saxena', gender: 'female', qual: ['MBBS', 'MD (Medicine)', 'FIACM'], exp: 17, spec: 'cardiologist', fee: 750, clinicIdx: 1, langs: ['Hindi', 'English'], reg: 'UPMC-38422', autoAccept: true },
  { name: 'Dr. Akash Chauhan', gender: 'male', qual: ['BDS'], exp: 6, spec: 'dentist', fee: 250, clinicIdx: 0, langs: ['Hindi', 'English'], reg: 'UPDC-29301', autoAccept: true },
  { name: 'Dr. Saba Parveen', gender: 'female', qual: ['MBBS', 'MS (OBG)'], exp: 10, spec: 'gynaecologist', fee: 550, clinicIdx: 4, langs: ['Hindi', 'English', 'Urdu'], reg: 'UPMC-58910', autoAccept: true },
  { name: 'Dr. Pankaj Mittal', gender: 'male', qual: ['MBBS', 'MD (Paediatrics)'], exp: 15, spec: 'paediatrician', fee: 500, clinicIdx: 0, langs: ['Hindi', 'English'], reg: 'UPMC-43210', autoAccept: true },
  { name: 'Dr. Gaurav Pachauri', gender: 'male', qual: ['MBBS', 'MS (Ortho)', 'Fellowship Joint Replacement'], exp: 14, spec: 'orthopaedic', fee: 650, clinicIdx: 1, langs: ['Hindi', 'English'], reg: 'UPMC-46502', autoAccept: true },
  { name: 'Dr. Meenakshi Garg', gender: 'female', qual: ['MBBS'], exp: 7, spec: 'general-physician', fee: 300, clinicIdx: 3, langs: ['Hindi', 'English'], reg: 'UPMC-64120', autoAccept: true },
  { name: 'Dr. Danish Ali', gender: 'male', qual: ['BDS', 'MDS (Oral Surgery)'], exp: 12, spec: 'dentist', fee: 450, clinicIdx: 4, langs: ['Hindi', 'English', 'Urdu'], reg: 'UPDC-17550', autoAccept: true },
];

export async function runSeed(connectionString?: string): Promise<void> {
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
    throw new Error('Demo seeding is disabled in production.');
  }
  const dbUrl =
    connectionString ||
    process.env.DATABASE_MIGRATION_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/adf_db';

  if (isSupabaseHost(new URL(dbUrl).hostname) && process.env.ALLOW_SUPABASE_DEMO_SEED !== 'true') {
    throw new Error('Demo seed blocked. Use a disposable Supabase project and opt in explicitly.');
  }
  const pool = new Pool(buildPgPoolConfig(dbUrl, 'migration'));
  const db = drizzle(pool, { schema });

  try {
    const existingCities = await db.select().from(schema.cities);
    if (existingCities.length > 0) {
      console.log('Seed already applied (cities present). Skipping.');
      return;
    }

    const demoPasswordHash = await argon2.hash('Password@123', { type: argon2.argon2id });

    // 1. City & Areas
    const [aligarh] = await db
      .insert(schema.cities)
      .values({ name: 'Aligarh', state: 'Uttar Pradesh', slug: 'aligarh', isActive: true })
      .returning();

    const areaRows = await db
      .insert(schema.areas)
      .values(
        ALIGARH_AREAS.map((a) => ({
          cityId: aligarh.id,
          nameEn: a.nameEn,
          nameHi: a.nameHi,
          slug: a.slug,
          lat: a.lat,
          lng: a.lng,
        })),
      )
      .returning();
    const areaMap = new Map(areaRows.map((a) => [a.slug, a]));

    // 2. Specialties & Symptoms
    const specRows = await db.insert(schema.specialties).values(SPECIALTIES_DATA).returning();
    const specMap = new Map(specRows.map((s) => [s.slug, s]));

    await db.insert(schema.symptoms).values([
      {
        nameEn: 'Fever & Cold',
        nameHi: 'बुखार और सर्दी',
        aliases: ['bukhar', 'fever', 'khansi', 'zukham', 'viral', 'cold', 'बुखार', 'सर्दी', 'खांसी'],
        specialtyIds: [specMap.get('general-physician')!.id, specMap.get('paediatrician')!.id],
      },
      {
        nameEn: 'Diabetes / Sugar & BP',
        nameHi: 'शुगर और ब्लड प्रेशर',
        aliases: ['sugar', 'diabetes', 'bp', 'blood pressure', 'madhumeh', 'शुगर', 'मधुमेह', 'बीपी'],
        specialtyIds: [specMap.get('general-physician')!.id, specMap.get('cardiologist')!.id],
      },
      {
        nameEn: 'Chest Pain & Heartbeat',
        nameHi: 'सीने में दर्द और घबराहट',
        aliases: ['chest pain', 'seene me dard', 'heart', 'dil', 'palpitation', 'ghabrahat', 'सीने में दर्द', 'दिल'],
        specialtyIds: [specMap.get('cardiologist')!.id],
      },
      {
        nameEn: 'Toothache & Gum Pain',
        nameHi: 'दांत दर्द और मसूड़े',
        aliases: ['daant dard', 'toothache', 'tooth pain', 'cavity', 'masoode', 'दांत दर्द', 'दांत'],
        specialtyIds: [specMap.get('dentist')!.id],
      },
      {
        nameEn: 'Pregnancy & Women Care',
        nameHi: 'गर्भावस्था और महिला रोग',
        aliases: ['pregnancy', 'periods', 'pcod', 'mahila rog', 'delivery', 'गर्भावस्था', 'पीरियड्स'],
        specialtyIds: [specMap.get('gynaecologist')!.id],
      },
      {
        nameEn: 'Child Vaccination & Fever',
        nameHi: 'बच्चों का बुखार और टीकाकरण',
        aliases: ['bacche ka bukhar', 'child fever', 'vaccination', 'teeka', 'pediatric', 'बच्चों', 'टीकाकरण'],
        specialtyIds: [specMap.get('paediatrician')!.id],
      },
      {
        nameEn: 'Knee, Back & Joint Pain',
        nameHi: 'घुटने, कमर और जोड़ों का दर्द',
        aliases: ['ghutne me dard', 'kamar dard', 'joint pain', 'fracture', 'haddi', 'back pain', 'घुटने', 'कमर दर्द'],
        specialtyIds: [specMap.get('orthopaedic')!.id],
      },
    ]);

    // 3. Plans & Core Platform Users
    const [freePlan] = await db
      .insert(schema.plans)
      .values({ name: 'Basic Clinic Free', priceInr: 0, features: { maxDoctors: 20 } })
      .returning();

    const [adminUser] = await db
      .insert(schema.users)
      .values([
        {
          name: 'Platform Admin',
          email: 'admin@aligarhdoctorfinder.in',
          phone: '+919999000001',
          passwordHash: demoPasswordHash,
          role: 'PLATFORM_ADMIN',
          status: 'ACTIVE',
        },
        {
          name: 'Support Agent',
          email: 'support@aligarhdoctorfinder.in',
          phone: '+919999000002',
          passwordHash: demoPasswordHash,
          role: 'SUPPORT_AGENT',
          status: 'ACTIVE',
        },
      ])
      .returning();

    // 4. Clinics + Orgs + Clinic Admin & Receptionist
    const createdClinics: Array<typeof schema.clinics.$inferSelect> = [];
    for (let i = 0; i < CLINICS_DATA.length; i++) {
      const c = CLINICS_DATA[i];
      const [org] = await db
        .insert(schema.organizations)
        .values({ type: 'clinic', name: c.name, status: 'ACTIVE', planId: freePlan.id })
        .returning();

      const [clinicAdmin] = await db
        .insert(schema.users)
        .values({
          name: `${c.name} Admin`,
          email: `clinic${i + 1}@aligarhdoctorfinder.in`,
          phone: `+91983710000${i + 1}`,
          passwordHash: demoPasswordHash,
          role: 'CLINIC_ADMIN',
          status: 'ACTIVE',
        })
        .returning();

      const [receptionist] = await db
        .insert(schema.users)
        .values({
          name: `${c.name} Desk`,
          email: `desk${i + 1}@aligarhdoctorfinder.in`,
          phone: `+91983720000${i + 1}`,
          passwordHash: demoPasswordHash,
          role: 'RECEPTIONIST',
          status: 'ACTIVE',
        })
        .returning();

      await db.insert(schema.memberships).values([
        { orgId: org.id, userId: clinicAdmin.id, role: 'owner', permissions: { canBookWalkin: true, canManageSchedules: true, canManageStaff: true } },
        { orgId: org.id, userId: receptionist.id, role: 'receptionist', permissions: { canBookWalkin: true, canManageSchedules: false, canManageStaff: false } },
      ]);

      const area = areaMap.get(c.areaSlug)!;
      const [clinic] = await db
        .insert(schema.clinics)
        .values({
          orgId: org.id,
          name: c.name,
          slug: c.slug,
          address: c.address,
          areaId: area.id,
          lat: c.lat,
          lng: c.lng,
          phone: c.phone,
          whatsappNumber: c.whatsappNumber,
          facilities: c.facilities,
          photos: [],
        })
        .returning();
      createdClinics.push(clinic);
    }

    // 5. 20 Doctors + Schedules
    const createdDoctorClinics: Array<{ dc: typeof schema.doctorClinics.$inferSelect; doc: typeof schema.doctors.$inferSelect }> = [];
    for (let i = 0; i < DOCTORS_DATA.length; i++) {
      const d = DOCTORS_DATA[i];
      const clinic = createdClinics[d.clinicIdx];
      const cleanSlug = d.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

      const [docUser] = await db
        .insert(schema.users)
        .values({
          name: d.name.replace(/^Dr\.\s*/i, 'Dr. '),
          email: `doctor${i + 1}@aligarhdoctorfinder.in`,
          phone: `+9198373000${String(i + 1).padStart(2, '0')}`,
          passwordHash: demoPasswordHash,
          role: 'DOCTOR',
          status: 'ACTIVE',
        })
        .returning();

      await db.insert(schema.memberships).values({
        orgId: clinic.orgId,
        userId: docUser.id,
        role: 'doctor',
        permissions: { canBookWalkin: true, canManageSchedules: true },
      });

      const [doc] = await db
        .insert(schema.doctors)
        .values({
          userId: docUser.id,
          orgId: clinic.orgId,
          name: d.name.replace(/^Dr\.([A-Za-z])/, 'Dr. $1'),
          slug: `${cleanSlug}-aligarh`,
          gender: d.gender,
          qualifications: d.qual,
          experienceYears: d.exp,
          specialtyIds: [specMap.get(d.spec)!.id],
          languages: d.langs,
          bio: `Experienced ${d.spec.replace('-', ' ')} practicing in Aligarh with ${d.exp} years of clinical experience.`,
          faqs: [
            {
              questionEn: 'Do I need to bring previous reports?',
              answerEn: 'Yes, please carry recent prescriptions, lab reports, and current medications.',
              questionHi: 'क्या मुझे पुरानी रिपोर्ट साथ लानी चाहिए?',
              answerHi: 'जी हां, कृपया हाल की दवाइयों का पर्चा और जांच रिपोर्ट साथ लाएं।',
            },
          ],
          regCouncil: 'Uttar Pradesh Medical Council',
          regNumber: d.reg,
          verificationStatus: i < 19 ? 'APPROVED' : 'PENDING',
          verifiedAt: i < 19 ? new Date() : null,
          isActive: true,
        })
        .returning();

      const [dc] = await db
        .insert(schema.doctorClinics)
        .values({
          doctorId: doc.id,
          clinicId: clinic.id,
          fee: d.fee,
          followupFee: Math.max(100, d.fee - 150),
          slotMinutes: 15,
          bufferMinutes: 5,
          maxPerDay: 30,
          advanceDays: 14,
          minNoticeMinutes: 30,
          autoAccept: d.autoAccept,
        })
        .returning();

      await db.insert(schema.appointmentTypes).values({
        doctorClinicId: dc.id,
        mode: 'clinic',
        duration: 15,
        fee: d.fee,
      });

      // Weekly schedule Mon-Sat (1..6), morning + evening
      const ruleRows: Array<{ doctorClinicId: string; weekday: number; startTime: string; endTime: string }> = [];
      for (const weekday of [1, 2, 3, 4, 5, 6]) {
        ruleRows.push({ doctorClinicId: dc.id, weekday, startTime: '09:30', endTime: '13:30' });
        if (weekday !== 6) {
          ruleRows.push({ doctorClinicId: dc.id, weekday, startTime: '17:00', endTime: '20:00' });
        }
      }
      await db.insert(schema.availabilityRules).values(ruleRows);
      createdDoctorClinics.push({ dc, doc });
    }

    // 6. Featured Listings (max 2 active)
    const now = new Date();
    const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    await db.insert(schema.featuredListings).values([
      {
        doctorId: createdDoctorClinics[0].doc.id,
        cityId: aligarh.id,
        specialtyId: specMap.get('general-physician')!.id,
        startAt: now,
        endAt: nextMonth,
        position: 1,
      },
      {
        doctorId: createdDoctorClinics[1].doc.id,
        cityId: aligarh.id,
        specialtyId: specMap.get('cardiologist')!.id,
        startAt: now,
        endAt: nextMonth,
        position: 2,
      },
    ]);

    // 7. Sample Patients + Appointments + Completed Reviews
    const [patient1] = await db
      .insert(schema.users)
      .values({
        name: 'Amit Kumar',
        phone: '+919876543210',
        role: 'PATIENT',
        status: 'ACTIVE',
      })
      .returning();

    const [profile1] = await db
      .insert(schema.patientProfiles)
      .values({
        userId: patient1.id,
        name: 'Amit Kumar',
        gender: 'male',
        relation: 'self',
      })
      .returning();

    const tomorrowStr = toIstDateString(addMinutes(now, 24 * 60));
    const upcomingStart = istDateTimeToUtc(tomorrowStr, '10:10');
    const upcomingEnd = addMinutes(upcomingStart, 15);
    const pastStart = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    const pastEnd = addMinutes(pastStart, 15);

    const [completedAppt] = await db
      .insert(schema.appointments)
      .values({
        doctorClinicId: createdDoctorClinics[0].dc.id,
        patientProfileId: profile1.id,
        timeRange: `[${pastStart.toISOString()},${pastEnd.toISOString()})`,
        slotStartUtc: pastStart,
        slotEndUtc: pastEnd,
        status: 'COMPLETED',
        source: 'web',
        policySnapshot: buildPolicySnapshot() as unknown as Record<string, unknown>,
        createdBy: patient1.id,
      })
      .returning();

    await db.insert(schema.appointmentEvents).values([
      { appointmentId: completedAppt.id, event: 'HELD', actorId: patient1.id },
      { appointmentId: completedAppt.id, event: 'CONFIRMED', actorId: patient1.id },
      { appointmentId: completedAppt.id, event: 'COMPLETED', actorId: adminUser.id },
    ]);

    await db.insert(schema.reviews).values({
      appointmentId: completedAppt.id,
      doctorId: createdDoctorClinics[0].doc.id,
      patientUserId: patient1.id,
      rating: 5,
      comment: 'Very polite doctor and minimal waiting time at Ramghat Road clinic.',
      status: 'APPROVED',
    });

    const [confirmedAppt] = await db
      .insert(schema.appointments)
      .values({
        doctorClinicId: createdDoctorClinics[1].dc.id,
        patientProfileId: profile1.id,
        timeRange: `[${upcomingStart.toISOString()},${upcomingEnd.toISOString()})`,
        slotStartUtc: upcomingStart,
        slotEndUtc: upcomingEnd,
        status: 'CONFIRMED',
        source: 'web',
        policySnapshot: buildPolicySnapshot() as unknown as Record<string, unknown>,
        createdBy: patient1.id,
      })
      .returning();

    await db.insert(schema.appointmentEvents).values([
      { appointmentId: confirmedAppt.id, event: 'HELD', actorId: patient1.id },
      { appointmentId: confirmedAppt.id, event: 'CONFIRMED', actorId: patient1.id },
    ]);

    // 8. Notification Templates (en + hi)
    await db.insert(schema.notificationTemplates).values([
      {
        key: 'booking_confirmed',
        channel: 'whatsapp',
        language: 'en',
        body: 'Namaste {{patientName}}, your appointment with {{doctorName}} at {{clinicName}} is confirmed for {{slotTime}}.',
      },
      {
        key: 'booking_confirmed',
        channel: 'whatsapp',
        language: 'hi',
        body: 'नमस्ते {{patientName}}, {{clinicName}} में {{doctorName}} के साथ आपका अपॉइंटमेंट {{slotTime}} के लिए कन्फर्म हो गया है।',
      },
      {
        key: 'booking_confirmed',
        channel: 'sms',
        language: 'en',
        body: 'Confirmed: {{doctorName}} at {{clinicName}} on {{slotTime}}. -Aligarh Doctor Finder',
      },
      {
        key: 'reminder_24h',
        channel: 'whatsapp',
        language: 'en',
        body: 'Reminder: Appointment with {{doctorName}} tomorrow at {{slotTime}} ({{clinicName}}).',
      },
      {
        key: 'reminder_2h',
        channel: 'whatsapp',
        language: 'en',
        body: 'Reminder: Your visit with {{doctorName}} is in 2 hours ({{slotTime}}) at {{clinicName}}.',
      },
      {
        key: 'review_request',
        channel: 'whatsapp',
        language: 'en',
        body: 'Thank you for visiting {{doctorName}}. Share your feedback on Aligarh Doctor Finder.',
      },
    ]);

    console.log('Seed completed: 1 city, 8 areas, 6 specialties, 5 clinics, 20 doctors, sample appointments & templates.');
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
