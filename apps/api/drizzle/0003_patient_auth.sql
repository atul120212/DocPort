-- Keep provider subjects private. Existing phone and staff accounts stay independent.
CREATE TABLE adf.patient_auth (
  subject uuid PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES adf.users(id) ON DELETE CASCADE
);
ALTER TABLE adf.patient_auth ENABLE ROW LEVEL SECURITY;
CREATE POLICY patient_auth_system ON adf.patient_auth
  USING (adf.app_ctx_role() = 'SYSTEM') WITH CHECK (adf.app_ctx_role() = 'SYSTEM');
REVOKE ALL ON adf.patient_auth FROM PUBLIC;
GRANT SELECT, INSERT, DELETE ON adf.patient_auth TO adf_app;
