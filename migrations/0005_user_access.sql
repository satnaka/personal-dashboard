-- Legacy sign-ins stay in OTP_ACCOUNTS. Only new, independently provisioned
-- accounts have a database login email. Never bind one to the owner.
ALTER TABLE users ADD COLUMN login_email TEXT COLLATE NOCASE
  CHECK (login_email IS NULL OR (username <> 'wmanwar' AND length(login_email) BETWEEN 3 AND 254));
CREATE UNIQUE INDEX users_login_email ON users(login_email);
