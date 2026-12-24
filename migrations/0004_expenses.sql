CREATE TABLE expense_entries (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  first_month TEXT NOT NULL,
  last_month TEXT NOT NULL,
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX expense_months ON expense_entries(user_id, last_month, first_month);

CREATE TABLE expense_preferences (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  show_calendar INTEGER NOT NULL DEFAULT 1 CHECK (show_calendar IN (0, 1))
);
