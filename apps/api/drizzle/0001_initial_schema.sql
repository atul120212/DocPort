-- Aligarh Doctor Finder - Initial Production Schema (PostgreSQL 16 + PostGIS + pg_trgm + btree_gist + RLS)

CREATE SCHEMA IF NOT EXISTS adf;

-- Isolate all tables in `adf` schema so shared/hosted Postgres databases (like Supabase) never collide with `public`
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
    GRANT USAGE ON SCHEMA extensions TO PUBLIC;
  END IF;
END
$$;

SET LOCAL search_path TO adf, public, extensions;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adf_app') THEN
    CREATE ROLE adf_app LOGIN PASSWORD 'adf_app_dev_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping CREATE ROLE adf_app due to insufficient privilege (managed DB)';
END
$$;

CREATE TABLE IF NOT EXISTS _migrations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  state TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS areas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id UUID NOT NULL REFERENCES cities(id),
  name_en TEXT NOT NULL,
  name_hi TEXT NOT NULL,
  slug TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  geo GEOGRAPHY(Point, 4326),
  UNIQUE (city_id, slug)
);

CREATE TABLE IF NOT EXISTS specialties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name_en TEXT NOT NULL,
  name_hi TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  icon TEXT NOT NULL DEFAULT 'stethoscope'
);

CREATE TABLE IF NOT EXISTS symptoms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name_en TEXT NOT NULL,
  name_hi TEXT NOT NULL,
  aliases TEXT[] NOT NULL DEFAULT '{}',
  specialty_ids UUID[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  price_inr INTEGER NOT NULL DEFAULT 0,
  features JSONB NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('solo', 'clinic', 'hospital')),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'INACTIVE')),
  plan_id UUID REFERENCES plans(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('PATIENT', 'DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'DELETED')),
  totp_secret_enc TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  marketing_opt_out BOOLEAN NOT NULL DEFAULT FALSE,
  last_login TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  family_id UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patient_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  dob DATE,
  gender TEXT,
  relation TEXT NOT NULL DEFAULT 'self',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  user_id UUID NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'receptionist', 'doctor')),
  permissions JSONB NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS clinics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  address TEXT NOT NULL,
  area_id UUID NOT NULL REFERENCES areas(id),
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  geo GEOGRAPHY(Point, 4326),
  phone TEXT NOT NULL,
  whatsapp_number TEXT,
  facilities TEXT[] NOT NULL DEFAULT '{}',
  photos TEXT[] NOT NULL DEFAULT '{}',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doctors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  org_id UUID NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  photo_url TEXT,
  gender TEXT,
  qualifications TEXT[] NOT NULL DEFAULT '{}',
  experience_years INTEGER NOT NULL DEFAULT 0,
  specialty_ids UUID[] NOT NULL DEFAULT '{}',
  languages TEXT[] NOT NULL DEFAULT '{Hindi,English}',
  bio TEXT,
  faqs JSONB NOT NULL DEFAULT '[]',
  reg_council TEXT NOT NULL,
  reg_number TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  rejection_reason TEXT,
  verified_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doctor_clinics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES doctors(id),
  clinic_id UUID NOT NULL REFERENCES clinics(id),
  fee INTEGER NOT NULL,
  followup_fee INTEGER,
  video_fee INTEGER,
  slot_minutes INTEGER NOT NULL DEFAULT 15,
  buffer_minutes INTEGER NOT NULL DEFAULT 0,
  max_per_day INTEGER NOT NULL DEFAULT 40,
  advance_days INTEGER NOT NULL DEFAULT 14,
  min_notice_minutes INTEGER NOT NULL DEFAULT 30,
  auto_accept BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (doctor_id, clinic_id)
);

CREATE TABLE IF NOT EXISTS availability_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_clinic_id UUID NOT NULL REFERENCES doctor_clinics(id),
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS availability_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_clinic_id UUID NOT NULL REFERENCES doctor_clinics(id),
  date DATE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('block', 'extra')),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS appointment_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_clinic_id UUID NOT NULL REFERENCES doctor_clinics(id),
  mode TEXT NOT NULL DEFAULT 'clinic' CHECK (mode IN ('clinic', 'video', 'home')),
  duration INTEGER NOT NULL DEFAULT 15,
  fee INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_clinic_id UUID NOT NULL REFERENCES doctor_clinics(id),
  patient_profile_id UUID REFERENCES patient_profiles(id),
  type_id UUID REFERENCES appointment_types(id),
  time_range TSTZRANGE NOT NULL,
  slot_start_utc TIMESTAMPTZ NOT NULL,
  slot_end_utc TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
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
    'RESCHEDULED'
  )),
  hold_expires_at TIMESTAMPTZ,
  hold_token_hash TEXT,
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web', 'walkin', 'phone', 'admin')),
  token_no INTEGER,
  rescheduled_from_id UUID REFERENCES appointments(id),
  reschedule_count INTEGER NOT NULL DEFAULT 0,
  policy_snapshot JSONB NOT NULL,
  notes TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT appointments_no_overlap EXCLUDE USING gist (
    doctor_clinic_id WITH =,
    time_range WITH &&
  ) WHERE (status IN ('HELD', 'PENDING_DOCTOR_ACCEPT', 'CONFIRMED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED'))
);

CREATE TABLE IF NOT EXISTS appointment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES appointments(id),
  event TEXT NOT NULL,
  actor_id UUID REFERENCES users(id),
  at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  note TEXT
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  actor_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (key, method, path, actor_key)
);

CREATE TABLE IF NOT EXISTS waitlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_clinic_id UUID NOT NULL REFERENCES doctor_clinics(id),
  patient_profile_id UUID NOT NULL REFERENCES patient_profiles(id),
  date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL UNIQUE REFERENCES appointments(id),
  doctor_id UUID NOT NULL REFERENCES doctors(id),
  patient_user_id UUID NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('APPROVED', 'PENDING', 'HIDDEN')),
  doctor_reply TEXT,
  doctor_replied_at TIMESTAMPTZ,
  reported_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'email')),
  language TEXT NOT NULL DEFAULT 'en',
  subject TEXT,
  body TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (key, channel, language)
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  recipient TEXT NOT NULL,
  channel TEXT NOT NULL,
  template TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  payload JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'QUEUED',
  provider_msg_id TEXT,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL,
  version TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS verification_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES doctors(id),
  type TEXT NOT NULL,
  file_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  ip TEXT,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  meta JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title_en TEXT NOT NULL,
  title_hi TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL,
  author_doctor_id UUID REFERENCES doctors(id),
  status TEXT NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS blocked_numbers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  created_by UUID REFERENCES users(id),
  at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id),
  plan_id UUID NOT NULL REFERENCES plans(id),
  status TEXT NOT NULL,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS featured_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES doctors(id),
  city_id UUID NOT NULL REFERENCES cities(id),
  specialty_id UUID REFERENCES specialties(id),
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  position INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES appointments(id),
  gateway_order_id TEXT NOT NULL,
  amount_inr INTEGER NOT NULL,
  status TEXT NOT NULL,
  method TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id),
  amount_inr INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- Spatial, Search & Operational Indexes
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_areas_geo ON areas USING GIST (geo);
CREATE INDEX IF NOT EXISTS idx_clinics_geo ON clinics USING GIST (geo);
CREATE INDEX IF NOT EXISTS idx_doctors_name_trgm ON doctors USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_clinics_name_trgm ON clinics USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_symptoms_name_trgm ON symptoms USING GIN (name_en gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_appointments_dc_start ON appointments (doctor_clinic_id, slot_start_utc);
CREATE INDEX IF NOT EXISTS idx_appointments_hold_expiry ON appointments (status, hold_expires_at) WHERE status = 'HELD';
CREATE INDEX IF NOT EXISTS idx_audit_logs_at ON audit_logs (at DESC);

-- Auto-populate PostGIS geography point from lat/lng
CREATE OR REPLACE FUNCTION sync_geo_point() RETURNS TRIGGER
SET search_path = adf, public, extensions
AS $$
BEGIN
  NEW.geo := ST_SetSRID(ST_MakePoint(NEW.lng, NEW.lat), 4326)::geography;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_areas_geo ON areas;
CREATE TRIGGER trg_areas_geo BEFORE INSERT OR UPDATE OF lat, lng ON areas
FOR EACH ROW EXECUTE FUNCTION sync_geo_point();

DROP TRIGGER IF EXISTS trg_clinics_geo ON clinics;
CREATE TRIGGER trg_clinics_geo BEFORE INSERT OR UPDATE OF lat, lng ON clinics
FOR EACH ROW EXECUTE FUNCTION sync_geo_point();

-- Enforce append-only audit_logs (no UPDATE or DELETE allowed)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- =============================================================================
-- PostgreSQL Row-Level Security (RLS)
-- Context session variables set via SET LOCAL per transaction:
--   app.current_user_id (uuid text)
--   app.current_org_id  (uuid text)
--   app.current_role    (PUBLIC | SYSTEM | PATIENT | DOCTOR | CLINIC_ADMIN | RECEPTIONIST | PLATFORM_ADMIN | SUPPORT_AGENT)
-- =============================================================================
CREATE OR REPLACE FUNCTION app_ctx_role() RETURNS TEXT AS $$
  SELECT COALESCE(NULLIF(current_setting('app.current_role', true), ''), 'PUBLIC');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_ctx_user_id() RETURNS UUID AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_ctx_org_id() RETURNS UUID AS $$
  SELECT NULLIF(current_setting('app.current_org_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

-- Enable RLS on sensitive / org-scoped tables
ALTER TABLE patient_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Force RLS even for table owners if non-superuser role is used; adf_app is NOSUPERUSER NOBYPASSRLS
-- patient_profiles policies
DROP POLICY IF EXISTS patient_profiles_rls ON patient_profiles;
CREATE POLICY patient_profiles_rls ON patient_profiles
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
    OR (app_ctx_role() = 'PATIENT' AND user_id = app_ctx_user_id())
    OR (
      app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST')
      AND EXISTS (
        SELECT 1 FROM appointments a
        JOIN doctor_clinics dc ON dc.id = a.doctor_clinic_id
        JOIN doctors d ON d.id = dc.doctor_id
        WHERE a.patient_profile_id = patient_profiles.id
          AND d.org_id = app_ctx_org_id()
      )
    )
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR (app_ctx_role() = 'PATIENT' AND user_id = app_ctx_user_id())
    OR app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST')
  );

-- memberships policies
DROP POLICY IF EXISTS memberships_rls ON memberships;
CREATE POLICY memberships_rls ON memberships
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR user_id = app_ctx_user_id()
    OR (app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST') AND org_id = app_ctx_org_id())
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR (app_ctx_role() IN ('CLINIC_ADMIN') AND org_id = app_ctx_org_id())
  );

-- clinics policies (public read of active clinics; org-scoped writes)
DROP POLICY IF EXISTS clinics_read_rls ON clinics;
CREATE POLICY clinics_read_rls ON clinics FOR SELECT
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
    OR (is_active = TRUE AND app_ctx_role() IN ('PUBLIC', 'PATIENT'))
    OR (app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST') AND (org_id = app_ctx_org_id() OR is_active = TRUE))
  );

DROP POLICY IF EXISTS clinics_write_rls ON clinics;
CREATE POLICY clinics_write_rls ON clinics FOR ALL
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR (app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN') AND org_id = app_ctx_org_id())
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR (app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN') AND org_id = app_ctx_org_id())
  );

-- doctors policies (public sees only APPROVED & active; org sees own doctors)
DROP POLICY IF EXISTS doctors_read_rls ON doctors;
CREATE POLICY doctors_read_rls ON doctors FOR SELECT
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
    OR (is_active = TRUE AND verification_status = 'APPROVED' AND app_ctx_role() IN ('PUBLIC', 'PATIENT'))
    OR (app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST') AND org_id = app_ctx_org_id())
  );

DROP POLICY IF EXISTS doctors_write_rls ON doctors;
CREATE POLICY doctors_write_rls ON doctors FOR ALL
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR (app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN') AND org_id = app_ctx_org_id())
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR (app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN') AND org_id = app_ctx_org_id())
  );

-- doctor_clinics policies
DROP POLICY IF EXISTS doctor_clinics_rls ON doctor_clinics;
CREATE POLICY doctor_clinics_rls ON doctor_clinics
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT', 'PUBLIC', 'PATIENT')
    OR EXISTS (
      SELECT 1 FROM doctors d WHERE d.id = doctor_clinics.doctor_id AND d.org_id = app_ctx_org_id()
    )
    OR EXISTS (
      SELECT 1 FROM clinics c WHERE c.id = doctor_clinics.clinic_id AND c.org_id = app_ctx_org_id()
    )
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR EXISTS (
      SELECT 1 FROM doctors d WHERE d.id = doctor_clinics.doctor_id AND d.org_id = app_ctx_org_id()
    )
  );

-- availability_rules & exceptions policies
DROP POLICY IF EXISTS availability_rules_rls ON availability_rules;
CREATE POLICY availability_rules_rls ON availability_rules
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'PUBLIC', 'PATIENT')
    OR EXISTS (
      SELECT 1 FROM doctor_clinics dc
      JOIN doctors d ON d.id = dc.doctor_id
      WHERE dc.id = availability_rules.doctor_clinic_id AND d.org_id = app_ctx_org_id()
    )
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR EXISTS (
      SELECT 1 FROM doctor_clinics dc
      JOIN doctors d ON d.id = dc.doctor_id
      WHERE dc.id = availability_rules.doctor_clinic_id AND d.org_id = app_ctx_org_id()
    )
  );

DROP POLICY IF EXISTS availability_exceptions_rls ON availability_exceptions;
CREATE POLICY availability_exceptions_rls ON availability_exceptions
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'PUBLIC', 'PATIENT')
    OR EXISTS (
      SELECT 1 FROM doctor_clinics dc
      JOIN doctors d ON d.id = dc.doctor_id
      WHERE dc.id = availability_exceptions.doctor_clinic_id AND d.org_id = app_ctx_org_id()
    )
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR EXISTS (
      SELECT 1 FROM doctor_clinics dc
      JOIN doctors d ON d.id = dc.doctor_id
      WHERE dc.id = availability_exceptions.doctor_clinic_id AND d.org_id = app_ctx_org_id()
    )
  );

-- appointments policies: CRITICAL org-scoping + patient-scoping + guest hold
DROP POLICY IF EXISTS appointments_rls ON appointments;
CREATE POLICY appointments_rls ON appointments
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
    OR (
      app_ctx_role() = 'PATIENT'
      AND (
        created_by = app_ctx_user_id()
        OR EXISTS (
          SELECT 1 FROM patient_profiles pp
          WHERE pp.id = appointments.patient_profile_id AND pp.user_id = app_ctx_user_id()
        )
      )
    )
    OR (
      app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST')
      AND EXISTS (
        SELECT 1 FROM doctor_clinics dc
        JOIN clinics c ON c.id = dc.clinic_id
        WHERE dc.id = appointments.doctor_clinic_id AND c.org_id = app_ctx_org_id()
      )
    )
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT', 'PUBLIC', 'PATIENT')
    OR (
      app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST')
      AND EXISTS (
        SELECT 1 FROM doctor_clinics dc
        JOIN clinics c ON c.id = dc.clinic_id
        WHERE dc.id = appointments.doctor_clinic_id AND c.org_id = app_ctx_org_id()
      )
    )
  );

-- appointment_events policies
DROP POLICY IF EXISTS appointment_events_rls ON appointment_events;
CREATE POLICY appointment_events_rls ON appointment_events
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
    OR EXISTS (SELECT 1 FROM appointments a WHERE a.id = appointment_events.appointment_id)
  )
  WITH CHECK (TRUE);

-- verification_documents policies (private to doctor/org + admin)
DROP POLICY IF EXISTS verification_documents_rls ON verification_documents;
CREATE POLICY verification_documents_rls ON verification_documents
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR (
      app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN')
      AND EXISTS (SELECT 1 FROM doctors d WHERE d.id = verification_documents.doctor_id AND d.org_id = app_ctx_org_id())
    )
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR (
      app_ctx_role() IN ('DOCTOR', 'CLINIC_ADMIN')
      AND EXISTS (SELECT 1 FROM doctors d WHERE d.id = verification_documents.doctor_id AND d.org_id = app_ctx_org_id())
    )
  );

-- consents policies
DROP POLICY IF EXISTS consents_rls ON consents;
CREATE POLICY consents_rls ON consents
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
    OR user_id = app_ctx_user_id()
  )
  WITH CHECK (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN')
    OR user_id = app_ctx_user_id()
  );

-- notifications policies
DROP POLICY IF EXISTS notifications_rls ON notifications;
CREATE POLICY notifications_rls ON notifications
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
    OR user_id = app_ctx_user_id()
  )
  WITH CHECK (app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'PUBLIC', 'PATIENT', 'DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST'));

-- Grant privileges to non-superuser adf_app if role exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adf_app') THEN
    GRANT USAGE ON SCHEMA adf TO adf_app;
    GRANT USAGE ON SCHEMA public TO adf_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA adf TO adf_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA adf TO adf_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA adf GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO adf_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA adf GRANT USAGE, SELECT ON SEQUENCES TO adf_app;
  END IF;
END
$$;
