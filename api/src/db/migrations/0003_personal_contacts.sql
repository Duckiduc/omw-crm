-- Adds personal-vs-professional contact categorization plus personal-relationship
-- fields (relationship type, birthday, how we met) and a child table for other
-- important dates (anniversaries, etc). All contacts default to 'professional'
-- to match existing data.

ALTER TABLE contacts ADD COLUMN category VARCHAR(20) NOT NULL DEFAULT 'professional'
  CHECK (category IN ('personal', 'professional'));
ALTER TABLE contacts ADD COLUMN relationship VARCHAR(20)
  CHECK (relationship IN ('family', 'friend', 'partner', 'acquaintance', 'other'));
ALTER TABLE contacts ADD COLUMN birthday DATE;
ALTER TABLE contacts ADD COLUMN how_we_met TEXT;

CREATE INDEX idx_contacts_category ON contacts(category);

CREATE TABLE contact_important_dates (
  id SERIAL PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  label VARCHAR(100) NOT NULL,
  date DATE NOT NULL,
  recurring BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_contact_important_dates_contact_id ON contact_important_dates(contact_id);
