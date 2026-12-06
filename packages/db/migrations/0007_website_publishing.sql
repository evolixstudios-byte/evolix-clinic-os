ALTER TABLE sites ADD COLUMN draft_content jsonb;
ALTER TABLE sites ADD COLUMN draft_revision integer NOT NULL DEFAULT 0;
ALTER TABLE sites ADD COLUMN published_content jsonb;
ALTER TABLE sites ADD COLUMN published_version integer NOT NULL DEFAULT 1;

CREATE TABLE site_versions (
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  site_id uuid NOT NULL,
  version integer NOT NULL CHECK (version>0),
  content jsonb NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid REFERENCES users(id),
  PRIMARY KEY(clinic_id,site_id,version),
  FOREIGN KEY(clinic_id,site_id) REFERENCES sites(clinic_id,id)
);

ALTER TABLE clinic_domains ADD COLUMN is_primary boolean NOT NULL DEFAULT false;
UPDATE clinic_domains SET is_primary=true WHERE id IN (
  SELECT DISTINCT ON (clinic_id) id FROM clinic_domains WHERE type='subdomain' AND verified_at IS NOT NULL ORDER BY clinic_id,id
);
CREATE UNIQUE INDEX one_primary_site_domain ON clinic_domains(clinic_id) WHERE is_primary;

CREATE TABLE clinic_domain_claims (
  clinic_id uuid NOT NULL REFERENCES clinics(id),
  host text NOT NULL,
  token text NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY(clinic_id,host)
);

ALTER TABLE site_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON site_versions USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic());

ALTER TABLE clinic_domain_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_domain_claims FORCE ROW LEVEL SECURITY;
CREATE POLICY clinic_scope ON clinic_domain_claims USING (clinic_id=app_clinic()) WITH CHECK (clinic_id=app_clinic());
