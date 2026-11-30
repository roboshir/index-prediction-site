CREATE UNIQUE INDEX idx_entries_contest_email
ON entries(contest_id, email COLLATE NOCASE);
