ALTER TABLE appointments DROP CONSTRAINT appointments_source_check;
ALTER TABLE appointments ADD CONSTRAINT appointments_source_check CHECK (source IN ('website','reception','portal','lead'));
CREATE TABLE leads (
  id uuid NOT NULL DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id), branch_id uuid NOT NULL,
  first_name text NOT NULL, last_name text NOT NULL, phone text NOT NULL, message text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','booked','closed')),
  request_id uuid NOT NULL, appointment_id uuid, assigned_to uuid REFERENCES users(id),
  consent_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(clinic_id,id), UNIQUE(clinic_id,request_id), UNIQUE(clinic_id,appointment_id),
  FOREIGN KEY(clinic_id,branch_id) REFERENCES branches(clinic_id,id),
  FOREIGN KEY(clinic_id,appointment_id) REFERENCES appointments(clinic_id,id),
  CHECK ((status='booked')=(appointment_id IS NOT NULL))
);
CREATE INDEX leads_inbox ON leads(clinic_id,branch_id,status,created_at DESC);
CREATE INDEX leads_rate ON leads(clinic_id,created_at DESC);

CREATE TABLE inventory_items (
  clinic_id uuid NOT NULL REFERENCES clinics(id), id uuid NOT NULL DEFAULT gen_random_uuid(), sku text NOT NULL, name text NOT NULL,
  category text NOT NULL CHECK(category IN ('medicine','consumable','equipment','other')), unit text NOT NULL,
  reorder_level integer NOT NULL CHECK(reorder_level>=0), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(clinic_id,id), UNIQUE(clinic_id,sku)
);
CREATE TABLE stock_batches (
  clinic_id uuid NOT NULL REFERENCES clinics(id), id uuid NOT NULL DEFAULT gen_random_uuid(), item_id uuid NOT NULL,
  branch_id uuid NOT NULL, batch_number text NOT NULL, expires_on date, quantity integer NOT NULL CHECK(quantity>=0),
  cost_minor integer NOT NULL CHECK(cost_minor>=0), PRIMARY KEY(clinic_id,id), UNIQUE(clinic_id,item_id,branch_id,batch_number),
  UNIQUE(clinic_id,id,branch_id), FOREIGN KEY(clinic_id,item_id) REFERENCES inventory_items(clinic_id,id),
  FOREIGN KEY(clinic_id,branch_id) REFERENCES branches(clinic_id,id)
);
CREATE TABLE stock_movements (
  clinic_id uuid NOT NULL REFERENCES clinics(id), id uuid NOT NULL DEFAULT gen_random_uuid(), batch_id uuid NOT NULL,
  branch_id uuid NOT NULL, request_id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('received','used','waste','correction')),
  delta integer NOT NULL CHECK(delta<>0), reason text NOT NULL, appointment_id uuid, recorded_by uuid NOT NULL REFERENCES users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(clinic_id,id), UNIQUE(clinic_id,request_id),
  FOREIGN KEY(clinic_id,batch_id,branch_id) REFERENCES stock_batches(clinic_id,id,branch_id),
  FOREIGN KEY(clinic_id,appointment_id) REFERENCES appointments(clinic_id,id)
);
CREATE INDEX stock_movement_history ON stock_movements(clinic_id,branch_id,recorded_at DESC);

CREATE TABLE whatsapp_templates (
  clinic_id uuid NOT NULL REFERENCES clinics(id), id uuid NOT NULL DEFAULT gen_random_uuid(), name text NOT NULL, language text NOT NULL,
  event_key text NOT NULL CHECK(event_key IN ('appointment.created','appointment.reminder','appointment.rescheduled','appointment.cancelled')),
  body text NOT NULL, variables text[] NOT NULL, provider_id text, provider_status text NOT NULL DEFAULT 'DRAFT',
  enabled boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
  PRIMARY KEY(clinic_id,id), UNIQUE(clinic_id,name,language), CHECK(NOT enabled OR (provider_status='APPROVED' AND provider_id IS NOT NULL))
);
CREATE UNIQUE INDEX whatsapp_event_active ON whatsapp_templates(clinic_id,event_key,language) WHERE enabled;

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['leads','inventory_items','stock_batches','stock_movements','whatsapp_templates'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',name);
    EXECUTE format('CREATE POLICY clinic_scope ON %I USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic())',name);
  END LOOP;
END $$;

-- The migration role owns the tables and updates the existing role matrix for previously provisioned clinics.
UPDATE roles r SET permissions=ARRAY(SELECT DISTINCT permission FROM unnest(r.permissions || CASE r.key
  WHEN 'clinic_owner' THEN ARRAY['lead.write','inventory.read','inventory.write','reports.read','messages.write']
  WHEN 'clinic_admin' THEN ARRAY['lead.write','inventory.read','inventory.write','reports.read','messages.write']
  WHEN 'receptionist' THEN ARRAY['lead.write','reports.read']
  WHEN 'nurse_assistant' THEN ARRAY['inventory.read']
  WHEN 'pharmacist_lab' THEN ARRAY['inventory.read','inventory.write']
  WHEN 'doctor' THEN ARRAY['reports.read']
  WHEN 'accountant' THEN ARRAY['inventory.read','reports.read']
  ELSE ARRAY[]::text[] END) permission);
