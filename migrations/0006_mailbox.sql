CREATE TABLE IF NOT EXISTS mailbox (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL CHECK(channel IN ('site','email')),
  member_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  peer TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('received','sent','sending','failed','draft')),
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  starred INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  trashed INTEGER NOT NULL DEFAULT 0,
  attachments INTEGER NOT NULL DEFAULT 0,
  reply_to TEXT,
  provider_id TEXT
);
CREATE INDEX IF NOT EXISTS mailbox_folder ON mailbox(trashed,archived,status,created DESC);
CREATE INDEX IF NOT EXISTS mailbox_site ON mailbox(member_id,created DESC) WHERE channel='site';
