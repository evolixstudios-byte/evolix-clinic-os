CREATE TABLE encounters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  appointment_id uuid NOT NULL,
  pack_key text NOT NULL,
  template_version integer NOT NULL CHECK (template_version > 0),
  document jsonb NOT NULL DEFAULT '{}',
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  opened_by uuid NOT NULL REFERENCES users(id),
  opened_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  signed_by uuid REFERENCES users(id),
  signed_at timestamptz,
  prescription jsonb,
  CHECK ((signed_at IS NULL AND signed_by IS NULL AND prescription IS NULL)
      OR (signed_at IS NOT NULL AND signed_by IS NOT NULL AND prescription IS NOT NULL)),
  UNIQUE (clinic_id,id),
  UNIQUE (clinic_id,appointment_id),
  UNIQUE (clinic_id,id,appointment_id),
  FOREIGN KEY (clinic_id,appointment_id) REFERENCES appointments(clinic_id,id)
);

CREATE TABLE encounter_vitals (
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  encounter_id uuid NOT NULL,
  measurements jsonb NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  recorded_by uuid NOT NULL REFERENCES users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clinic_id,encounter_id),
  FOREIGN KEY (clinic_id,encounter_id) REFERENCES encounters(clinic_id,id)
);

ALTER TABLE encounters ENABLE ROW LEVEL SECURITY;
ALTER TABLE encounters FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON encounters USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic());

ALTER TABLE encounter_vitals ENABLE ROW LEVEL SECURITY;
ALTER TABLE encounter_vitals FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON encounter_vitals USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic());

ALTER TABLE invoices ADD COLUMN encounter_id uuid;
ALTER TABLE invoices ADD CONSTRAINT invoices_encounter_appointment
  FOREIGN KEY (clinic_id,encounter_id,appointment_id) REFERENCES encounters(clinic_id,id,appointment_id);

UPDATE roles SET permissions=permissions||ARRAY['vitals.read','vitals.write']
  WHERE key IN ('clinic_owner','clinic_admin','nurse_assistant');
UPDATE roles SET permissions=permissions||ARRAY['clinical.write','vitals.read','vitals.write']
  WHERE key='doctor';

