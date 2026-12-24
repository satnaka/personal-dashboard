-- Appwrite owns the code. Reserve one short-lived challenge per existing user.
CREATE TABLE email_codes (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  nonce TEXT NOT NULL,
  token_id TEXT,
  sent_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX email_codes_expiry ON email_codes(expires_at);
CREATE INDEX auth_attempts_window ON auth_attempts(window_started);

-- Keep the new sessions separate from the previous password-based release.
CREATE TABLE otp_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX otp_sessions_expires_at ON otp_sessions(expires_at);
