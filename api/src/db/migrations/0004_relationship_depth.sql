-- Personal-relationship depth: last-contacted tracking + check-in cadence,
-- contact-to-contact relationship links, photo (server-managed upload path,
-- not an arbitrary client-supplied URL), and gift ideas / wishlist.

ALTER TABLE contacts ADD COLUMN last_contacted_at TIMESTAMP;
ALTER TABLE contacts ADD COLUMN check_in_frequency_days INTEGER;
ALTER TABLE contacts ADD COLUMN photo_url TEXT;

CREATE TABLE contact_relationships (
  id SERIAL PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  related_contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  label VARCHAR(50) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (contact_id <> related_contact_id)
);
CREATE INDEX idx_contact_relationships_contact_id ON contact_relationships(contact_id);
CREATE INDEX idx_contact_relationships_related_contact_id ON contact_relationships(related_contact_id);

CREATE TABLE contact_gift_ideas (
  id SERIAL PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  description VARCHAR(255) NOT NULL,
  occasion VARCHAR(100),
  purchased BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_contact_gift_ideas_contact_id ON contact_gift_ideas(contact_id);
