-- Imports that can be undone, and data protection: source, permissions and objections.

CREATE TABLE import_batches (
  id SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('contacts', 'organizations', 'sample')),
  filename VARCHAR(255),
  created_count INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  undone_at TIMESTAMPTZ
);
ALTER TABLE organizations ADD COLUMN import_batch_id INTEGER REFERENCES import_batches(id) ON DELETE SET NULL;
ALTER TABLE contacts ADD COLUMN import_batch_id INTEGER REFERENCES import_batches(id) ON DELETE SET NULL;
ALTER TABLE deals ADD COLUMN import_batch_id INTEGER REFERENCES import_batches(id) ON DELETE SET NULL;
ALTER TABLE activities ADD COLUMN import_batch_id INTEGER REFERENCES import_batches(id) ON DELETE SET NULL;
CREATE INDEX idx_organizations_batch ON organizations(import_batch_id) WHERE import_batch_id IS NOT NULL;
CREATE INDEX idx_contacts_batch ON contacts(import_batch_id) WHERE import_batch_id IS NOT NULL;
CREATE INDEX idx_deals_batch ON deals(import_batch_id) WHERE import_batch_id IS NOT NULL;
CREATE INDEX idx_activities_batch ON activities(import_batch_id) WHERE import_batch_id IS NOT NULL;

ALTER TABLE contacts
  ADD COLUMN data_source VARCHAR(255),
  ADD COLUMN audience VARCHAR(20) NOT NULL DEFAULT 'professional' CHECK (audience IN ('professional', 'consumer')),
  ADD COLUMN anonymised_at TIMESTAMPTZ;

-- Each decision is kept as proof. The latest one per channel applies.
CREATE TABLE contact_permissions (
  id SERIAL PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  channel VARCHAR(10) NOT NULL CHECK (channel IN ('email', 'phone')),
  status VARCHAR(10) NOT NULL CHECK (status IN ('consented', 'objected')),
  source VARCHAR(255),
  wording TEXT,
  decided_on DATE NOT NULL DEFAULT CURRENT_DATE,
  expires_on DATE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_contact_permissions_contact ON contact_permissions(contact_id, channel, id DESC);

-- Outlives the contact, so importing the same person again restores the objection.
CREATE TABLE objections (
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  channel VARCHAR(10) NOT NULL CHECK (channel IN ('email', 'phone')),
  value_hash VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, channel, value_hash)
);

-- May we prospect this person on this channel? Professionals can be contacted
-- unless they object. Consumers must have agreed, and agreement can run out.
CREATE FUNCTION contact_permission(contact INTEGER, audience TEXT, wanted_channel TEXT) RETURNS TEXT
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (SELECT CASE
       WHEN p.status = 'objected' THEN 'objected'
       WHEN p.expires_on < CURRENT_DATE THEN CASE audience WHEN 'consumer' THEN 'expired' ELSE 'allowed' END
       ELSE 'consented' END
     FROM public.contact_permissions p
     WHERE p.contact_id = contact AND p.channel = wanted_channel ORDER BY p.id DESC LIMIT 1),
    CASE audience WHEN 'consumer' THEN 'missing' ELSE 'allowed' END)
$$;

-- For finding likely duplicates by name.
CREATE INDEX idx_organizations_name ON organizations USING GIN (search_text(name) gin_trgm_ops);
CREATE INDEX idx_contacts_name ON contacts USING GIN (search_text(first_name, last_name) gin_trgm_ops);

-- For matching a whole import file at once.
CREATE INDEX idx_organizations_phone_key ON organizations(phone_key);
CREATE INDEX idx_contacts_phone_key ON contacts(phone_key);
CREATE INDEX idx_organizations_email ON organizations(lower(email));
CREATE INDEX idx_organizations_name_key ON organizations(search_text(name));
CREATE INDEX idx_contacts_name_key ON contacts(search_text(first_name, last_name));

-- Lists read one page in order instead of sorting everything.
CREATE INDEX idx_activities_list ON activities(workspace_id, completed, due_date, completed_at DESC, id DESC);
CREATE INDEX idx_activities_due ON activities(workspace_id, due_date, id) WHERE NOT completed;
CREATE INDEX idx_activities_recent ON activities(workspace_id, completed_at DESC, id DESC) WHERE completed;
CREATE INDEX idx_activities_person ON activities((COALESCE(assignee_id, owner_id)));
CREATE INDEX idx_activities_exchanges ON activities(organization_id, completed_at DESC)
  WHERE completed AND type IN ('call', 'email', 'meeting');
CREATE INDEX idx_deals_list ON deals(workspace_id, closed_at DESC, created_at DESC, id DESC);
CREATE INDEX idx_deals_board ON deals(stage_id, closed_at DESC, expected_close_date, id DESC);
