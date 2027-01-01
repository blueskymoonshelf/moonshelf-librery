-- Day numbers and hours use UTC+7. Only aggregated opening counts refer to a title.
CREATE TABLE IF NOT EXISTS audience_days (
  day INTEGER NOT NULL,
  visitor TEXT NOT NULL,
  arrival INTEGER NOT NULL CHECK (arrival BETWEEN 0 AND 23),
  first_read INTEGER CHECK (first_read BETWEEN 0 AND 23),
  PRIMARY KEY (day,visitor)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS title_opens (
  day INTEGER NOT NULL,
  book TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  opens INTEGER NOT NULL,
  PRIMARY KEY (day,book)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS analytics_start (
  id INTEGER PRIMARY KEY CHECK (id=1),
  stamp INTEGER NOT NULL
);
INSERT OR IGNORE INTO analytics_start VALUES(1,unixepoch()*1000);
