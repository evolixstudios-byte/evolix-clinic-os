CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text UNIQUE NOT NULL, name text NOT NULL,
  limits jsonb NOT NULL, allowed_modules text[] NOT NULL
);
INSERT INTO plans(key,name,limits,allowed_modules) VALUES
 ('starter','Starter','{"branches":1,"clinicians":2}',ARRAY['general']),
 ('pro','Pro','{"branches":3,"clinicians":20}',ARRAY['general','dental','physio']);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL,
  name text NOT NULL, password_hash text NOT NULL, platform_role text CHECK (platform_role IN ('platform_owner','platform_support')),
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id),
  revoked_at timestamptz, expires_at timestamptz NOT NULL
);
CREATE TABLE clinics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text UNIQUE NOT NULL, name text NOT NULL,
  plan_id uuid NOT NULL REFERENCES plans(id), specialty_primary text NOT NULL,
  timezone text NOT NULL, currency char(3) NOT NULL DEFAULT 'INR', locale text NOT NULL DEFAULT 'en-IN',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('trial','active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE clinic_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  host text UNIQUE NOT NULL, type text NOT NULL CHECK (type IN ('subdomain','custom')), verified_at timestamptz
);
CREATE TABLE clinic_modules (
  clinic_id uuid NOT NULL REFERENCES clinics(id), module_key text NOT NULL, enabled boolean NOT NULL DEFAULT true,
  config jsonb NOT NULL DEFAULT '{}', PRIMARY KEY (clinic_id,module_key)
);
CREATE TABLE roles (
  clinic_id uuid NOT NULL REFERENCES clinics(id), key text NOT NULL,
  name text NOT NULL, permissions text[] NOT NULL, PRIMARY KEY(clinic_id,key)
);
CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  user_id uuid NOT NULL REFERENCES users(id), role_key text NOT NULL, active boolean NOT NULL DEFAULT true,
  branch_ids uuid[] NOT NULL DEFAULT '{}',
  UNIQUE(clinic_id,user_id), UNIQUE(clinic_id,id), FOREIGN KEY(clinic_id,role_key) REFERENCES roles(clinic_id,key)
);
CREATE TABLE platform_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id uuid REFERENCES users(id),
  action text NOT NULL, clinic_id uuid REFERENCES clinics(id), recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, clinic_id uuid NOT NULL REFERENCES clinics(id),
  user_id uuid REFERENCES users(id), action text NOT NULL, entity_type text NOT NULL,
  entity_id uuid, diff jsonb NOT NULL DEFAULT '{}', recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  name text NOT NULL, address text, phone text, is_main boolean NOT NULL DEFAULT false,
  UNIQUE(clinic_id,id)
);
CREATE UNIQUE INDEX branch_main ON branches (clinic_id) WHERE is_main;
CREATE TABLE departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  name text NOT NULL, slug text NOT NULL, description text NOT NULL DEFAULT '', show_on_website boolean NOT NULL DEFAULT false,
  UNIQUE(clinic_id,id), UNIQUE(clinic_id,slug)
);
CREATE TABLE staff_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  membership_id uuid NOT NULL, department_id uuid NOT NULL, display_name text NOT NULL, slug text NOT NULL,
  qualification text[] NOT NULL DEFAULT '{}', bio text NOT NULL DEFAULT '', photo_url text,
  show_on_website boolean NOT NULL DEFAULT false, UNIQUE(clinic_id,id), UNIQUE(clinic_id,slug), UNIQUE(clinic_id,membership_id),
  FOREIGN KEY (clinic_id,membership_id) REFERENCES memberships(clinic_id,id),
  FOREIGN KEY (clinic_id,department_id) REFERENCES departments(clinic_id,id)
);
CREATE TABLE services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  department_id uuid NOT NULL, pack_key text NOT NULL, name text NOT NULL, slug text NOT NULL,
  description text NOT NULL DEFAULT '', duration_minutes integer NOT NULL CHECK(duration_minutes BETWEEN 5 AND 480),
  price_minor integer NOT NULL CHECK(price_minor >= 0), tax_basis_points integer NOT NULL DEFAULT 0 CHECK(tax_basis_points BETWEEN 0 AND 10000),
  show_on_website boolean NOT NULL DEFAULT false, is_bookable_online boolean NOT NULL DEFAULT false,
  UNIQUE(clinic_id,id), UNIQUE(clinic_id,slug),
  FOREIGN KEY(clinic_id,department_id) REFERENCES departments(clinic_id,id)
);
CREATE TABLE staff_services (
  clinic_id uuid NOT NULL REFERENCES clinics(id), staff_id uuid NOT NULL, service_id uuid NOT NULL,
  PRIMARY KEY(clinic_id,staff_id,service_id),
  FOREIGN KEY(clinic_id,staff_id) REFERENCES staff_profiles(clinic_id,id),
  FOREIGN KEY(clinic_id,service_id) REFERENCES services(clinic_id,id)
);
CREATE TABLE working_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  staff_id uuid NOT NULL, branch_id uuid NOT NULL, weekday smallint NOT NULL CHECK(weekday BETWEEN 1 AND 7),
  start_time time NOT NULL, end_time time NOT NULL, CHECK(start_time < end_time),
  UNIQUE(clinic_id,staff_id,branch_id,weekday),
  FOREIGN KEY (clinic_id,staff_id) REFERENCES staff_profiles(clinic_id,id),
  FOREIGN KEY (clinic_id,branch_id) REFERENCES branches(clinic_id,id)
);
CREATE TABLE time_off (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  staff_id uuid NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, CHECK(starts_at<ends_at),
  FOREIGN KEY(clinic_id,staff_id) REFERENCES staff_profiles(clinic_id,id)
);
CREATE TABLE patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  uhid bigint GENERATED ALWAYS AS IDENTITY, first_name text NOT NULL, last_name text NOT NULL DEFAULT '',
  phone text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(clinic_id,phone), UNIQUE(clinic_id,id), UNIQUE(clinic_id,uhid)
);
CREATE TABLE patient_consents (
  clinic_id uuid NOT NULL REFERENCES clinics(id), patient_id uuid NOT NULL, kind text NOT NULL,
  version text NOT NULL, granted boolean NOT NULL, signed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(clinic_id,patient_id,kind,version),
  FOREIGN KEY(clinic_id,patient_id) REFERENCES patients(clinic_id,id)
);
CREATE TABLE appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  branch_id uuid NOT NULL, patient_id uuid NOT NULL, staff_id uuid NOT NULL, service_id uuid NOT NULL,
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, CHECK(starts_at < ends_at),
  status text NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','arrived','completed','cancelled','no_show')),
  source text NOT NULL CHECK(source IN ('website','reception','portal')),
  created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(clinic_id,id),
  FOREIGN KEY(clinic_id,branch_id) REFERENCES branches(clinic_id,id),
  FOREIGN KEY(clinic_id,patient_id) REFERENCES patients(clinic_id,id),
  FOREIGN KEY(clinic_id,staff_id) REFERENCES staff_profiles(clinic_id,id),
  FOREIGN KEY(clinic_id,service_id) REFERENCES services(clinic_id,id),
  CONSTRAINT appointments_no_provider_overlap EXCLUDE USING gist
    (clinic_id WITH =,staff_id WITH =,tstzrange(starts_at,ends_at,'[)') WITH &&)
    WHERE (status NOT IN ('cancelled','no_show'))
);
CREATE INDEX appointment_calendar_idx ON appointments(clinic_id,starts_at);
CREATE TABLE appointment_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, clinic_id uuid NOT NULL REFERENCES clinics(id),
  appointment_id uuid NOT NULL, from_status text, to_status text NOT NULL, actor_id uuid REFERENCES users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(clinic_id,appointment_id) REFERENCES appointments(clinic_id,id)
);
CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  appointment_id uuid NOT NULL, patient_id uuid NOT NULL, number bigint GENERATED ALWAYS AS IDENTITY,
  subtotal_minor integer NOT NULL CHECK(subtotal_minor>=0), tax_minor integer NOT NULL CHECK(tax_minor>=0),
  paid_minor integer NOT NULL DEFAULT 0 CHECK(paid_minor BETWEEN 0 AND subtotal_minor+tax_minor),
  currency char(3) NOT NULL, issued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(clinic_id,id), UNIQUE(clinic_id,appointment_id), UNIQUE(clinic_id,number),
  FOREIGN KEY(clinic_id,patient_id) REFERENCES patients(clinic_id,id),
  FOREIGN KEY(clinic_id,appointment_id) REFERENCES appointments(clinic_id,id)
);
CREATE TABLE invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  invoice_id uuid NOT NULL, service_id uuid NOT NULL, description text NOT NULL,
  quantity integer NOT NULL CHECK(quantity>0), unit_price_minor integer NOT NULL CHECK(unit_price_minor>=0),
  FOREIGN KEY(clinic_id,invoice_id) REFERENCES invoices(clinic_id,id), FOREIGN KEY(clinic_id,service_id) REFERENCES services(clinic_id,id)
);
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  invoice_id uuid NOT NULL, amount_minor integer NOT NULL CHECK(amount_minor>0), currency char(3) NOT NULL,
  method text NOT NULL CHECK(method IN ('cash','upi','card')), reference text, request_id uuid NOT NULL,
  received_by uuid NOT NULL REFERENCES users(id), paid_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(clinic_id,request_id), FOREIGN KEY(clinic_id,invoice_id) REFERENCES invoices(clinic_id,id)
);
CREATE TABLE phone_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  phone text NOT NULL, digest text NOT NULL, attempts smallint NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX challenge_rate_idx ON phone_challenges(clinic_id,phone,created_at);
CREATE TABLE sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid UNIQUE NOT NULL REFERENCES clinics(id),
  theme_key text NOT NULL, headline text NOT NULL, intro text NOT NULL, hero_image text,
  published_at timestamptz, UNIQUE(clinic_id,id)
);
CREATE TABLE site_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  site_id uuid NOT NULL, type text NOT NULL, variant text NOT NULL DEFAULT 'default',
  sort_order integer NOT NULL, is_visible boolean NOT NULL DEFAULT true,
  content jsonb NOT NULL DEFAULT '{}', bindings jsonb NOT NULL DEFAULT '{}',
  UNIQUE(clinic_id,site_id,sort_order), FOREIGN KEY(clinic_id,site_id) REFERENCES sites(clinic_id,id)
);
CREATE TABLE outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  type text NOT NULL, payload jsonb NOT NULL, available_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz, attempts integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), clinic_id uuid NOT NULL REFERENCES clinics(id),
  event_id uuid NOT NULL UNIQUE REFERENCES outbox_events(id), channel text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued','sent','failed')), provider_message_id text, sent_at timestamptz
);
CREATE INDEX outbox_ready_idx ON outbox_events(clinic_id,available_at) WHERE processed_at IS NULL;

CREATE FUNCTION app_clinic() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.clinic_id',true),'')::uuid $$;
CREATE FUNCTION app_user() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.user_id',true),'')::uuid $$;
CREATE FUNCTION app_platform_owner() RETURNS boolean LANGUAGE sql STABLE
AS $$ SELECT EXISTS(SELECT 1 FROM users WHERE id=app_user() AND active AND platform_role='platform_owner') $$;

ALTER TABLE clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinics FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON clinics USING(id=app_clinic() OR app_platform_owner()) WITH CHECK(id=app_clinic() OR app_platform_owner());

ALTER TABLE platform_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_audit_log FORCE ROW LEVEL SECURITY;
CREATE POLICY platform_audit_scope ON platform_audit_log USING (app_platform_owner()) WITH CHECK (app_platform_owner());

DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['clinic_domains','clinic_modules','roles','memberships','audit_logs','branches','departments','staff_profiles','services','staff_services','working_hours','time_off','patients','patient_consents','appointments','appointment_events','invoices','invoice_items','payments','phone_challenges','sites','site_sections','outbox_events','messages']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
    EXECUTE format('CREATE POLICY clinic_scope ON %I USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic())',tbl);
  END LOOP;
END $$;
CREATE POLICY membership_self ON memberships FOR SELECT USING (user_id=app_user());

CREATE FUNCTION resolve_public_host(target text) RETURNS TABLE(id uuid,slug text,name text,host text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp
AS $$ SELECT c.id,c.slug,c.name,d.host FROM clinic_domains d JOIN clinics c ON c.id=d.clinic_id
      WHERE d.host=target AND d.verified_at IS NOT NULL AND c.status IN ('trial','active') $$;
REVOKE ALL ON FUNCTION resolve_public_host(text) FROM PUBLIC;

CREATE FUNCTION active_clinics() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp
AS $$ SELECT id FROM clinics WHERE status IN ('trial','active') $$;
REVOKE ALL ON FUNCTION active_clinics() FROM PUBLIC;