-- Disposable test database only. Run as the migration owner after db:migrate.
BEGIN;
SET LOCAL search_path TO adf, extensions, public;
DO $$
DECLARE
  patient uuid := gen_random_uuid();
  profile uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  org uuid := gen_random_uuid();
  city uuid := gen_random_uuid();
  area uuid := gen_random_uuid();
  clinic uuid := gen_random_uuid();
  doctor uuid := gen_random_uuid();
  binding uuid := gen_random_uuid();
  booking uuid := gen_random_uuid();
BEGIN
  INSERT INTO users (id,name,role) VALUES (patient,'Test A','PATIENT'), (other_user,'Test B','PATIENT');
  INSERT INTO patient_profiles (id,user_id,name) VALUES (profile,patient,'Test A');
  INSERT INTO cities (id,name,state,slug) VALUES (city,'Test','Test',city::text);
  INSERT INTO areas (id,city_id,name_en,name_hi,slug,lat,lng) VALUES (area,city,'Test','Test',area::text,27,78);
  INSERT INTO organizations (id,type,name) VALUES (org,'clinic','Test');
  INSERT INTO clinics (id,org_id,name,slug,address,area_id,lat,lng,phone)
    VALUES (clinic,org,'Test',clinic::text,'Test',area,27,78,'0000000000');
  INSERT INTO users (id,name,role) VALUES (doctor,'Test doctor','DOCTOR');
  INSERT INTO doctors (id,user_id,org_id,name,slug,reg_council,reg_number)
    VALUES (doctor,doctor,org,'Test',doctor::text,'Test',doctor::text);
  INSERT INTO doctor_clinics (id,doctor_id,clinic_id,fee) VALUES (binding,doctor,clinic,100);
  INSERT INTO appointments (id,doctor_clinic_id,patient_profile_id,time_range,slot_start_utc,slot_end_utc,status,policy_snapshot)
    VALUES (booking,binding,profile,tstzrange(now(),now()+interval '15 minutes'),now(),now()+interval '15 minutes','CONFIRMED','{}');

  SET LOCAL ROLE adf_app;
  PERFORM set_config('app.current_role','SYSTEM',true);
  INSERT INTO patient_auth (subject,user_id) VALUES (gen_random_uuid(), patient);
  IF NOT EXISTS (SELECT 1 FROM patient_auth WHERE user_id=patient) THEN
    RAISE EXCEPTION 'Missing system access to patient identity';
  END IF;
  PERFORM set_config('app.current_role','PATIENT',true);
  PERFORM set_config('app.current_user_id',patient::text,true);
  IF EXISTS (SELECT 1 FROM patient_auth WHERE user_id=patient) THEN
    RAISE EXCEPTION 'Patient identity mapping exposed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM appointments WHERE id=booking) THEN RAISE EXCEPTION 'Profile owner cannot see booking'; END IF;
  PERFORM set_config('app.current_user_id',other_user::text,true);
  IF EXISTS (SELECT 1 FROM appointments WHERE id=booking) THEN RAISE EXCEPTION 'Unrelated patient can see booking'; END IF;
  PERFORM set_config('app.current_role','CLINIC_ADMIN',true);
  PERFORM set_config('app.current_org_id',org::text,true);
  IF NOT EXISTS (SELECT 1 FROM patient_profiles WHERE id=profile) THEN RAISE EXCEPTION 'Clinic cannot read profile'; END IF;
  PERFORM set_config('app.current_org_id',gen_random_uuid()::text,true);
  IF EXISTS (SELECT 1 FROM patient_profiles WHERE id=profile) THEN RAISE EXCEPTION 'Unrelated clinic can see profile'; END IF;
END
$$;
ROLLBACK;
