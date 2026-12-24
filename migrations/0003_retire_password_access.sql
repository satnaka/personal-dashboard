-- Run only after the OTP release is healthy. Old Pages deployments share D1.
-- Retire their login, registration and session queries without deleting records.
ALTER TABLE sessions RENAME TO retired_password_sessions;
ALTER TABLE users RENAME COLUMN password_hash TO retired_password_hash;
ALTER TABLE users RENAME COLUMN password_salt TO retired_password_salt;
