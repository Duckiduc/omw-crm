-- Company details, accent-free search, files, notifications and outgoing email.

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- "Éléonore" and "eleonore" give the same text. Names are schema-qualified so
-- that restoring a backup, which clears the search path, still works.
CREATE FUNCTION search_text(VARIADIC parts TEXT[]) RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT lower(public.unaccent('public.unaccent'::regdictionary, pg_catalog.array_to_string(parts, ' ')))
$$;

-- "+33 6 12 34 56 78" and "06.12.34.56.78" give the same digits.
CREATE FUNCTION phone_key(phone TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT NULLIF(pg_catalog.right(pg_catalog.regexp_replace(COALESCE(phone, ''), '\D', '', 'g'), 9), '')
$$;

ALTER TABLE organizations
  ADD COLUMN legal_name VARCHAR(255),
  ADD COLUMN siren VARCHAR(9) CHECK (siren ~ '^\d{9}$'),
  ADD COLUMN siret VARCHAR(14) CHECK (siret ~ '^\d{14}$'),
  ADD COLUMN vat_number VARCHAR(20),
  ADD COLUMN activity_code VARCHAR(10),
  ADD COLUMN type VARCHAR(20) NOT NULL DEFAULT 'prospect'
    CHECK (type IN ('prospect', 'customer', 'former_customer', 'supplier', 'partner')),
  ADD COLUMN postal_code VARCHAR(20),
  ADD COLUMN city VARCHAR(100),
  ADD COLUMN country VARCHAR(2),
  ADD COLUMN delivery_address TEXT,
  ADD COLUMN delivery_postal_code VARCHAR(20),
  ADD COLUMN delivery_city VARCHAR(100),
  ADD COLUMN delivery_country VARCHAR(2),
  ADD COLUMN customer_since DATE,
  ADD COLUMN customer_until DATE;
COMMENT ON COLUMN organizations.address IS 'Street of the billing address';

UPDATE organizations o SET type = 'customer', customer_since = won.first_win
FROM (
  SELECT d.organization_id, MIN(d.closed_at)::date AS first_win
  FROM deals d JOIN deal_stages s ON s.id = d.stage_id WHERE s.kind = 'won' GROUP BY 1
) won WHERE won.organization_id = o.id;

ALTER TABLE organizations
  ADD COLUMN search TEXT GENERATED ALWAYS AS
    (search_text(name, legal_name, siren, siret, city, industry, email, website)) STORED,
  ADD COLUMN phone_key TEXT GENERATED ALWAYS AS (phone_key(phone)) STORED;
ALTER TABLE contacts
  ADD COLUMN search TEXT GENERATED ALWAYS AS
    (search_text(VARIADIC ARRAY[first_name, last_name, email]::text[] || tags)) STORED,
  ADD COLUMN phone_key TEXT GENERATED ALWAYS AS (phone_key(phone)) STORED;
ALTER TABLE deals
  ADD COLUMN search TEXT GENERATED ALWAYS AS (search_text(title)) STORED;

CREATE INDEX idx_organizations_search ON organizations USING GIN (search gin_trgm_ops);
CREATE INDEX idx_contacts_search ON contacts USING GIN (search gin_trgm_ops);
CREATE INDEX idx_deals_search ON deals USING GIN (search gin_trgm_ops);
CREATE INDEX idx_organizations_phone ON organizations USING GIN (phone_key gin_trgm_ops);
CREATE INDEX idx_contacts_phone ON contacts USING GIN (phone_key gin_trgm_ops);
CREATE INDEX idx_contacts_email ON contacts (lower(email));
CREATE INDEX idx_organizations_siren ON organizations (siren);
CREATE INDEX idx_activities_contact_done ON activities(contact_id, completed_at DESC) WHERE completed;
CREATE INDEX idx_activities_deal_open ON activities(deal_id) WHERE NOT completed;

CREATE TABLE attachments (
  id SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  organization_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE,
  deal_id INTEGER REFERENCES deals(id) ON DELETE CASCADE,
  filename VARCHAR(255) NOT NULL,
  stored_name VARCHAR(100) NOT NULL UNIQUE,
  content_type VARCHAR(150) NOT NULL,
  size INTEGER NOT NULL,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (organization_id IS NOT NULL OR contact_id IS NOT NULL OR deal_id IS NOT NULL)
);
CREATE INDEX idx_attachments_organization ON attachments(organization_id);
CREATE INDEX idx_attachments_contact ON attachments(contact_id);
CREATE INDEX idx_attachments_deal ON attachments(deal_id);

CREATE TABLE notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind VARCHAR(30) NOT NULL,
  activity_id INTEGER REFERENCES activities(id) ON DELETE CASCADE,
  data JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ
);
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE email_queue (
  id SERIAL PRIMARY KEY,
  recipient VARCHAR(255) NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
