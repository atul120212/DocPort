-- Applied inside a transaction by db:migrate. Never expose adf through the Data API.
SET LOCAL search_path TO adf, extensions, public;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adf_app' AND NOT rolsuper AND NOT rolbypassrls) THEN
    RAISE EXCEPTION 'Provision a restricted adf_app role before migrating';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
    GRANT USAGE ON SCHEMA extensions TO adf_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA adf FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA adf FROM authenticated;
  END IF;
END
$$;

REVOKE ALL ON SCHEMA adf FROM PUBLIC;
GRANT USAGE ON SCHEMA adf TO adf_app;
REVOKE ALL ON adf._migrations FROM adf_app;

-- Break the appointments -> patient_profiles -> appointments policy cycle.
-- Only the table owner performs this narrow lookup. The caller cannot choose a user ID.
CREATE OR REPLACE FUNCTION adf.owns_patient_profile(profile_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1 FROM adf.patient_profiles AS p
    WHERE p.id = profile_id AND p.user_id = adf.app_ctx_user_id()
      AND adf.app_ctx_role() = 'PATIENT'
  );
$$;
REVOKE ALL ON FUNCTION adf.owns_patient_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION adf.owns_patient_profile(uuid) TO adf_app;

ALTER POLICY appointments_rls ON adf.appointments
  USING (
    app_ctx_role() IN ('SYSTEM', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
    OR (
      app_ctx_role() = 'PATIENT'
      AND (
        created_by = app_ctx_user_id()
        OR adf.owns_patient_profile(patient_profile_id)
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
  );

ALTER FUNCTION adf.sync_geo_point() SET search_path TO adf, extensions, public;
