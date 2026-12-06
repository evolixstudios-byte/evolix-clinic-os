CREATE TABLE investigation_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  encounter_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('lab','imaging')),
  name text NOT NULL,
  instructions text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','in_progress','completed','cancelled')),
  result_notes text NOT NULL DEFAULT '',
  ordered_by uuid NOT NULL REFERENCES users(id),
  ordered_at timestamptz NOT NULL DEFAULT now(),
  completed_by uuid REFERENCES users(id),
  completed_at timestamptz,
  UNIQUE (clinic_id,encounter_id,id),
  CHECK ((status='completed')=(completed_at IS NOT NULL AND completed_by IS NOT NULL)),
  FOREIGN KEY (clinic_id,encounter_id) REFERENCES encounters(clinic_id,id)
);

CREATE TABLE clinical_attachments (
  id uuid NOT NULL,
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  encounter_id uuid NOT NULL,
  investigation_id uuid,
  label text NOT NULL,
  filename text NOT NULL,
  mime text NOT NULL CHECK (mime IN ('application/pdf','image/png','image/jpeg')),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  sha256 char(64) NOT NULL,
  bytes bytea,
  storage_key text,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  ready_at timestamptz,
  PRIMARY KEY (clinic_id,id),
  CHECK ((bytes IS NULL) <> (storage_key IS NULL)),
  CHECK (bytes IS NULL OR (octet_length(bytes)=size_bytes AND ready_at IS NOT NULL)),
  FOREIGN KEY (clinic_id,encounter_id) REFERENCES encounters(clinic_id,id),
  FOREIGN KEY (clinic_id,encounter_id,investigation_id) REFERENCES investigation_orders(clinic_id,encounter_id,id)
);
CREATE INDEX clinical_attachments_encounter ON clinical_attachments(clinic_id,encounter_id);

ALTER TABLE outbox_events ADD CONSTRAINT outbox_clinic_id_key UNIQUE (clinic_id,id);

CREATE TABLE follow_up_reminders (
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  encounter_id uuid NOT NULL,
  outbox_id uuid NOT NULL,
  follow_up_date date NOT NULL,
  expires_at timestamptz NOT NULL,
  consent_phone text NOT NULL,
  consented_by uuid NOT NULL REFERENCES users(id),
  consented_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  PRIMARY KEY (clinic_id,encounter_id),
  UNIQUE (clinic_id,outbox_id),
  FOREIGN KEY (clinic_id,encounter_id) REFERENCES encounters(clinic_id,id),
  FOREIGN KEY (clinic_id,outbox_id) REFERENCES outbox_events(clinic_id,id)
);

ALTER TABLE investigation_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE investigation_orders FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON investigation_orders USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic());

ALTER TABLE clinical_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_attachments FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON clinical_attachments USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic());

ALTER TABLE follow_up_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE follow_up_reminders FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON follow_up_reminders USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic());

