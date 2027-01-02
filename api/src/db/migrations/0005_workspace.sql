-- One shared workspace replaces per-user records and one-by-one sharing.
-- Existing installs become one workspace holding every professional record;
-- personal contacts stay visible only to the person who created them.

-- Moments in time become timezone-aware, so "today" can follow the workspace.
DO $$
DECLARE col RECORD;
BEGIN
  FOR col IN
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND data_type = 'timestamp without time zone'
  LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN %I TYPE TIMESTAMPTZ', col.table_name, col.column_name);
  END LOOP;
END $$;

CREATE TABLE workspaces (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  language VARCHAR(2) NOT NULL DEFAULT 'fr' CHECK (language IN ('fr', 'en')),
  currency VARCHAR(3) NOT NULL DEFAULT 'EUR',
  timezone VARCHAR(64) NOT NULL DEFAULT 'Europe/Paris',
  personal_mode BOOLEAN NOT NULL DEFAULT FALSE,
  company_lookup BOOLEAN NOT NULL DEFAULT TRUE,
  version_check BOOLEAN NOT NULL DEFAULT TRUE,
  contact_again_days INTEGER NOT NULL DEFAULT 90 CHECK (contact_again_days > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE teams (
  id SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX idx_teams_name ON teams(workspace_id, lower(name));

CREATE TABLE workspace_members (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'manager', 'member', 'reader')),
  team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_workspace_members_team ON workspace_members(team_id);

-- Upgraded installs keep the English interface they had until someone changes it.
INSERT INTO workspaces (name, language)
SELECT COALESCE((SELECT setting_value FROM system_settings WHERE setting_key = 'app_name'), 'OMW CRM'), 'en'
WHERE EXISTS (SELECT 1 FROM users);

INSERT INTO workspace_members (user_id, workspace_id, role)
SELECT u.id, w.id, CASE u.role WHEN 'admin' THEN 'admin' ELSE 'member' END
FROM users u CROSS JOIN workspaces w;

ALTER TABLE users DROP COLUMN role;
ALTER TABLE users
  ADD COLUMN language VARCHAR(2) CHECK (language IN ('fr', 'en')),
  ADD COLUMN deactivated_at TIMESTAMPTZ,
  ADD COLUMN session_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN totp_secret TEXT,
  ADD COLUMN totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN totp_last_step BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN recovery_codes TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN morning_email BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN morning_email_sent_on DATE;

-- Accounts now come from the setup page or an invitation.
DELETE FROM system_settings WHERE setting_key IN ('registration_enabled', 'app_name', 'max_users');

-- Invitation and password reset links. Only a hash of each link is kept.
CREATE TABLE account_links (
  id SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('invitation', 'password_reset')),
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  email VARCHAR(255) NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(20) CHECK (role IN ('admin', 'manager', 'member', 'reader')),
  team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);
CREATE INDEX idx_account_links_email ON account_links(email);

CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(50) NOT NULL,
  entity_type VARCHAR(30),
  entity_id INTEGER,
  old_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_log_created ON audit_log(workspace_id, created_at DESC);
CREATE INDEX idx_audit_log_entity ON audit_log(entity_type, entity_id);

-- ---------------------------------------------------------------- ownership
-- The user link becomes the owner, and no longer deletes records with the user.
ALTER TABLE organizations RENAME COLUMN user_id TO owner_id;
ALTER TABLE organizations DROP CONSTRAINT IF EXISTS organizations_user_id_fkey;
ALTER TABLE organizations
  ADD FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE,
  ADD COLUMN is_private BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE contacts RENAME COLUMN user_id TO owner_id;
ALTER TABLE contacts DROP CONSTRAINT IF EXISTS contacts_user_id_fkey;
ALTER TABLE contacts
  ADD FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;

ALTER TABLE deals RENAME COLUMN user_id TO owner_id;
ALTER TABLE deals DROP CONSTRAINT IF EXISTS deals_user_id_fkey;
ALTER TABLE deals
  ADD FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE,
  ADD COLUMN is_private BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN closed_at TIMESTAMPTZ,
  ALTER COLUMN currency SET DEFAULT 'EUR',
  ALTER COLUMN probability DROP NOT NULL,
  ALTER COLUMN probability DROP DEFAULT;

ALTER TABLE activities RENAME COLUMN user_id TO owner_id;
ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_user_id_fkey;
ALTER TABLE activities
  ADD FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE,
  ADD COLUMN is_private BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN assignee_id INTEGER REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN direction VARCHAR(3) CHECK (direction IN ('in', 'out')),
  ADD COLUMN end_at TIMESTAMPTZ,
  ADD COLUMN completed_at TIMESTAMPTZ;

ALTER TABLE activity_notes DROP CONSTRAINT IF EXISTS activity_notes_user_id_fkey;
ALTER TABLE activity_notes ADD FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;

UPDATE organizations SET workspace_id = (SELECT id FROM workspaces);
UPDATE contacts SET workspace_id = (SELECT id FROM workspaces);
UPDATE deals SET workspace_id = (SELECT id FROM workspaces);
UPDATE activities SET workspace_id = (SELECT id FROM workspaces), assignee_id = owner_id;
ALTER TABLE organizations ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE contacts ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE deals ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE activities ALTER COLUMN workspace_id SET NOT NULL;

-- ---------------------------------------------------------------- pipeline
-- Everyone had a copy of the same stages. Stages with the same name become one.
ALTER TABLE deal_stages
  ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE,
  ADD COLUMN kind VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (kind IN ('open', 'won', 'lost')),
  ADD COLUMN default_probability INTEGER NOT NULL DEFAULT 0 CHECK (default_probability BETWEEN 0 AND 100),
  ADD COLUMN archived_at TIMESTAMPTZ;
UPDATE deal_stages SET workspace_id = (SELECT id FROM workspaces);

CREATE TEMP TABLE stage_merge ON COMMIT DROP AS
SELECT id, FIRST_VALUE(id) OVER (PARTITION BY lower(trim(name)) ORDER BY order_index, id) AS kept_id
FROM deal_stages;
UPDATE deals d SET stage_id = m.kept_id FROM stage_merge m WHERE m.id = d.stage_id AND m.kept_id <> m.id;
DELETE FROM deal_stages s USING stage_merge m WHERE m.id = s.id AND m.kept_id <> m.id;
ALTER TABLE deal_stages DROP COLUMN user_id;

UPDATE deal_stages SET kind = CASE
  WHEN name ~* '(^|\W)(lost|perdue?s?)($|\W)' THEN 'lost'
  WHEN name ~* '(^|\W)(won|gagnée?s?)($|\W)' THEN 'won'
  WHEN name ~* '^closed($|\W)' THEN 'lost'
  ELSE 'open' END;

-- Every workspace needs at least one stage of each kind.
INSERT INTO deal_stages (name, order_index, workspace_id, kind)
SELECT v.name, v.position, w.id, v.kind
FROM workspaces w CROSS JOIN (VALUES ('Lead', 1, 'open'), ('Won', 1000, 'won'), ('Lost', 1001, 'lost')) AS v(name, position, kind)
WHERE NOT EXISTS (SELECT 1 FROM deal_stages s WHERE s.kind = v.kind);

UPDATE deal_stages s SET order_index = r.position,
  default_probability = CASE s.kind WHEN 'won' THEN 100 WHEN 'lost' THEN 0
    ELSE LEAST(90, 10 * ROUND(10.0 * r.open_position / (r.open_total + 1))) END
FROM (
  SELECT id, ROW_NUMBER() OVER (ORDER BY order_index, id) AS position,
    COUNT(*) FILTER (WHERE kind = 'open') OVER (ORDER BY order_index, id) AS open_position,
    COUNT(*) FILTER (WHERE kind = 'open') OVER () AS open_total
  FROM deal_stages
) r WHERE r.id = s.id;
ALTER TABLE deal_stages ALTER COLUMN workspace_id SET NOT NULL;

UPDATE deals SET stage_id = (SELECT id FROM deal_stages WHERE kind = 'open' ORDER BY order_index LIMIT 1)
WHERE stage_id IS NULL;
ALTER TABLE deals DROP CONSTRAINT IF EXISTS deals_stage_id_fkey;
ALTER TABLE deals ALTER COLUMN stage_id SET NOT NULL,
  ADD FOREIGN KEY (stage_id) REFERENCES deal_stages(id) ON DELETE RESTRICT;

UPDATE deals d SET closed_at = d.updated_at FROM deal_stages s WHERE s.id = d.stage_id AND s.kind <> 'open';
-- 0 was the value of a field left alone; the stage's default now fills that gap.
UPDATE deals d SET probability = NULL FROM deal_stages s
WHERE s.id = d.stage_id AND (d.probability = 0 OR s.kind <> 'open');

CREATE TABLE lost_reasons (
  id SERIAL PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  label VARCHAR(100) NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  archived_at TIMESTAMPTZ
);
INSERT INTO lost_reasons (workspace_id, label, order_index)
SELECT w.id, r.label, r.position FROM workspaces w
CROSS JOIN (VALUES ('Price', 1), ('Chose a competitor', 2), ('Project cancelled', 3), ('No answer', 4), ('Other', 5)) AS r(label, position);
ALTER TABLE deals ADD COLUMN lost_reason_id INTEGER REFERENCES lost_reasons(id) ON DELETE SET NULL;

CREATE TABLE deal_stage_changes (
  id SERIAL PRIMARY KEY,
  deal_id INTEGER NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  from_stage_id INTEGER REFERENCES deal_stages(id) ON DELETE SET NULL,
  to_stage_id INTEGER NOT NULL REFERENCES deal_stages(id) ON DELETE RESTRICT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_deal_stage_changes_deal ON deal_stage_changes(deal_id, changed_at);

-- ---------------------------------------------------------------- one history
UPDATE activities SET completed_at = LEAST(COALESCE(due_date, updated_at), updated_at) WHERE completed;

-- Personal matters and unattached to-dos were never meant for colleagues.
UPDATE activities a SET is_private = TRUE
WHERE (a.contact_id IS NULL AND a.organization_id IS NULL AND a.deal_id IS NULL)
   OR EXISTS (SELECT 1 FROM contacts c WHERE c.id = a.contact_id AND c.category = 'personal');

UPDATE activities a SET organization_id = d.organization_id
FROM deals d WHERE d.id = a.deal_id AND a.organization_id IS NULL;
UPDATE activities a SET organization_id = c.organization_id
FROM contacts c WHERE c.id = a.contact_id AND a.organization_id IS NULL;

INSERT INTO activities (type, subject, description, completed, completed_at, contact_id, organization_id,
  owner_id, assignee_id, workspace_id, is_private, created_at, updated_at)
SELECT 'note', COALESCE(n.title, ''), n.content, TRUE, n.created_at, n.contact_id, c.organization_id,
  n.user_id, n.user_id, c.workspace_id, c.category = 'personal', n.created_at, n.updated_at
FROM contact_notes n JOIN contacts c ON c.id = n.contact_id;
DROP TABLE contact_notes;

CREATE TABLE contact_employments (
  id SERIAL PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  "position" VARCHAR(100),
  started_on DATE,
  ended_on DATE
);
CREATE INDEX idx_contact_employments_contact ON contact_employments(contact_id);
CREATE INDEX idx_contact_employments_organization ON contact_employments(organization_id);
INSERT INTO contact_employments (contact_id, organization_id, "position")
SELECT id, organization_id, "position" FROM contacts WHERE organization_id IS NOT NULL;

-- Everyone in the workspace can now see what used to be shared one by one.
DROP TABLE shares;

ALTER INDEX idx_contacts_user_id RENAME TO idx_contacts_owner;
ALTER INDEX idx_organizations_user_id RENAME TO idx_organizations_owner;
ALTER INDEX idx_deals_user_id RENAME TO idx_deals_owner;
ALTER INDEX idx_activities_user_id RENAME TO idx_activities_owner;
CREATE INDEX idx_contacts_recent ON contacts(workspace_id, created_at DESC, id DESC);
CREATE INDEX idx_organizations_recent ON organizations(workspace_id, created_at DESC, id DESC);
CREATE INDEX idx_organizations_private ON organizations(id) WHERE is_private;
CREATE INDEX idx_deals_private ON deals(id) WHERE is_private;
CREATE INDEX idx_activities_open ON activities(assignee_id, due_date) WHERE NOT completed;
CREATE INDEX idx_activities_done ON activities(organization_id, completed_at DESC) WHERE completed;
