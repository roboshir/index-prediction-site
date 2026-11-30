CREATE TABLE winner_notifications (
  contest_id INTEGER NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 3),
  entry_id INTEGER NOT NULL,
  claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  resend_id TEXT,
  PRIMARY KEY (contest_id, rank),
  UNIQUE (contest_id, entry_id)
);
