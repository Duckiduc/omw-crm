-- Canonical shares schema. The legacy Node backend had two conflicting shares
-- migrations: `migrate.ts` (item_type/item_id/shared_by_user_id/shared_with_user_id,
-- which is what routes/shares.ts actually queries against) and a drifted, dead
-- `add-shares-migration.ts` (resource_type/resource_id/shared_by/shared_with) that
-- only ever ran as a no-op because the table already existed by the time it fired.
-- This migration keeps only the schema that was actually live.

CREATE TABLE shares (
  id SERIAL PRIMARY KEY,
  item_type VARCHAR(50) NOT NULL CHECK (item_type IN ('contact', 'organization', 'deal', 'activity')),
  item_id INTEGER NOT NULL,
  shared_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shared_with_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permissions VARCHAR(10) NOT NULL DEFAULT 'read' CHECK (permissions IN ('read', 'write')),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (item_type, item_id, shared_by_user_id, shared_with_user_id)
);

CREATE INDEX idx_shares_shared_with ON shares(shared_with_user_id);
CREATE INDEX idx_shares_shared_by ON shares(shared_by_user_id);
CREATE INDEX idx_shares_item ON shares(item_type, item_id);
