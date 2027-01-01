CREATE TABLE IF NOT EXISTS user_email (
  user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  verified INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS email_codes (
  user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK(purpose IN ('reset','link')),
  nonce TEXT NOT NULL UNIQUE, verifier TEXT NOT NULL, email TEXT NOT NULL,
  session TEXT, issued INTEGER NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user,purpose)
);
CREATE INDEX IF NOT EXISTS code_expiry ON email_codes(expires);
-- Only a database operator can issue an emergency key. No HTTP endpoint can issue or read it.
CREATE TABLE IF NOT EXISTS owner_recovery (
  name TEXT PRIMARY KEY COLLATE NOCASE REFERENCES users(name) ON DELETE CASCADE,
  code TEXT NOT NULL DEFAULT (lower(hex(randomblob(24)))),
  expires INTEGER NOT NULL DEFAULT (unixepoch() + 1200)
);
