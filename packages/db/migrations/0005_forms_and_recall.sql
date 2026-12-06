CREATE TABLE form_templates (
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  pack_key text NOT NULL,
  kind text NOT NULL CHECK (kind='consultation'),
  version integer NOT NULL CHECK (version>1),
  schema jsonb NOT NULL,
  published_by uuid NOT NULL REFERENCES users(id),
  published_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clinic_id,pack_key,kind,version)
);

CREATE TABLE recall_rules (
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  pack_key text NOT NULL,
  enabled boolean NOT NULL,
  interval_value integer NOT NULL,
  interval_unit text NOT NULL CHECK (interval_unit IN ('days','months')),
  version integer NOT NULL CHECK (version>0),
  CHECK ((interval_unit='days' AND interval_value BETWEEN 1 AND 730)
    OR (interval_unit='months' AND interval_value BETWEEN 1 AND 24)),
  PRIMARY KEY (clinic_id,pack_key)
);

CREATE TABLE treatment_recalls (
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  plan_id uuid NOT NULL,
  consent_phone text NOT NULL,
  consented_by uuid NOT NULL REFERENCES users(id),
  consented_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  outbox_id uuid,
  due_date date,
  expires_at timestamptz,
  PRIMARY KEY (clinic_id,plan_id),
  UNIQUE (clinic_id,outbox_id),
  CHECK ((outbox_id IS NULL AND due_date IS NULL AND expires_at IS NULL)
    OR (outbox_id IS NOT NULL AND due_date IS NOT NULL AND expires_at IS NOT NULL)),
  FOREIGN KEY (clinic_id,plan_id) REFERENCES treatment_plans(clinic_id,id),
  FOREIGN KEY (clinic_id,outbox_id) REFERENCES outbox_events(clinic_id,id)
);

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['form_templates','recall_rules','treatment_recalls']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',table_name);
    EXECUTE format('CREATE POLICY clinic_scope ON %I USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic())',table_name);
  END LOOP;
END $$;
