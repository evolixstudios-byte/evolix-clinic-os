ALTER TABLE appointments ADD CONSTRAINT treatment_appointment_identity UNIQUE (clinic_id,id,patient_id,staff_id,branch_id,service_id);

CREATE TABLE treatment_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  origin_appointment_id uuid NOT NULL,
  patient_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  pack_key text NOT NULL,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  accepted_name text,
  accepted_by uuid REFERENCES users(id),
  completed_at timestamptz,
  UNIQUE (clinic_id,id),
  UNIQUE (clinic_id,id,patient_id,staff_id,branch_id),
  CHECK ((accepted_at IS NULL AND accepted_name IS NULL AND accepted_by IS NULL)
      OR (accepted_at IS NOT NULL AND accepted_name IS NOT NULL AND accepted_by IS NOT NULL)),
  CHECK (completed_at IS NULL OR accepted_at IS NOT NULL),
  FOREIGN KEY (clinic_id,origin_appointment_id) REFERENCES appointments(clinic_id,id),
  FOREIGN KEY (clinic_id,patient_id) REFERENCES patients(clinic_id,id),
  FOREIGN KEY (clinic_id,staff_id) REFERENCES staff_profiles(clinic_id,id),
  FOREIGN KEY (clinic_id,branch_id) REFERENCES branches(clinic_id,id)
);
CREATE INDEX treatment_plans_patient ON treatment_plans(clinic_id,patient_id,staff_id,branch_id);

CREATE TABLE treatment_plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  service_id uuid NOT NULL,
  title text NOT NULL,
  target jsonb NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 60),
  unit_price_minor integer NOT NULL CHECK (unit_price_minor >= 0),
  tax_basis_points integer NOT NULL CHECK (tax_basis_points BETWEEN 0 AND 10000),
  package_name text,
  package_price_minor integer CHECK (package_price_minor > 0),
  package_valid_days integer CHECK (package_valid_days BETWEEN 1 AND 365),
  UNIQUE (clinic_id,plan_id,id),
  UNIQUE (clinic_id,plan_id,id,service_id),
  CHECK ((package_name IS NULL AND package_price_minor IS NULL AND package_valid_days IS NULL)
      OR (package_name IS NOT NULL AND package_price_minor IS NOT NULL AND package_valid_days IS NOT NULL)),
  FOREIGN KEY (clinic_id,plan_id) REFERENCES treatment_plans(clinic_id,id),
  FOREIGN KEY (clinic_id,service_id) REFERENCES services(clinic_id,id)
);

CREATE TABLE treatment_sessions (
  clinic_id uuid NOT NULL,
  appointment_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  item_id uuid NOT NULL,
  patient_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  service_id uuid NOT NULL,
  completed_at timestamptz,
  PRIMARY KEY (clinic_id,appointment_id),
  FOREIGN KEY (clinic_id,appointment_id,patient_id,staff_id,branch_id,service_id)
    REFERENCES appointments(clinic_id,id,patient_id,staff_id,branch_id,service_id),
  FOREIGN KEY (clinic_id,plan_id,patient_id,staff_id,branch_id) REFERENCES treatment_plans(clinic_id,id,patient_id,staff_id,branch_id),
  FOREIGN KEY (clinic_id,plan_id,item_id,service_id) REFERENCES treatment_plan_items(clinic_id,plan_id,id,service_id)
);
CREATE INDEX treatment_sessions_item ON treatment_sessions(clinic_id,plan_id,item_id);

CREATE TABLE package_balances (
  clinic_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  item_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  sessions_total integer NOT NULL CHECK (sessions_total BETWEEN 1 AND 60),
  sessions_used integer NOT NULL CHECK (sessions_used BETWEEN 1 AND sessions_total),
  expires_on date NOT NULL,
  PRIMARY KEY (clinic_id,plan_id,item_id),
  UNIQUE (clinic_id,invoice_id),
  FOREIGN KEY (clinic_id,plan_id,item_id) REFERENCES treatment_plan_items(clinic_id,plan_id,id),
  FOREIGN KEY (clinic_id,invoice_id) REFERENCES invoices(clinic_id,id)
);

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['treatment_plans','treatment_plan_items','treatment_sessions','package_balances']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',table_name);
    EXECUTE format('CREATE POLICY clinic_scope ON %I USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic())',table_name);
  END LOOP;
END $$;

