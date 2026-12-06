ALTER TABLE phone_challenges ADD COLUMN purpose text NOT NULL DEFAULT 'booking' CHECK (purpose IN ('booking','portal'));
CREATE INDEX phone_challenges_recent ON phone_challenges(clinic_id,created_at);

CREATE TABLE patient_sessions (
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  digest char(64) NOT NULL,
  phone text NOT NULL,
  patient_id uuid,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  PRIMARY KEY (clinic_id,digest),
  FOREIGN KEY (clinic_id,patient_id) REFERENCES patients(clinic_id,id)
);

ALTER TABLE payments ALTER COLUMN received_by DROP NOT NULL;
ALTER TABLE payments DROP CONSTRAINT payments_method_check;
ALTER TABLE payments ADD COLUMN provider_payment_id text;
ALTER TABLE payments ADD CONSTRAINT payment_source CHECK (
  (method IN ('cash','upi','card') AND received_by IS NOT NULL AND provider_payment_id IS NULL)
  OR (method='online' AND received_by IS NULL AND provider_payment_id IS NOT NULL));
ALTER TABLE payments ADD CONSTRAINT payment_provider_reference UNIQUE(clinic_id,provider_payment_id);

CREATE TABLE online_checkouts (
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL,
  amount_minor integer NOT NULL CHECK (amount_minor>0),
  currency char(3) NOT NULL,
  provider_link_id text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (clinic_id,id),
  UNIQUE (clinic_id,provider_link_id),
  FOREIGN KEY (clinic_id,invoice_id) REFERENCES invoices(clinic_id,id)
);
CREATE UNIQUE INDEX one_open_checkout ON online_checkouts(clinic_id,invoice_id) WHERE status='open';

ALTER TABLE patient_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON patient_sessions USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic());

ALTER TABLE online_checkouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE online_checkouts FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON online_checkouts USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic());
