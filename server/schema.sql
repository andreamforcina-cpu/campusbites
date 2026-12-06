CREATE TABLE IF NOT EXISTS campus_users (
  id uuid PRIMARY KEY,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS campus_sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES campus_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS campus_sessions_expiry ON campus_sessions (expires_at);

CREATE TABLE IF NOT EXISTS campus_auth_limits (
  key text NOT NULL,
  window_start bigint NOT NULL,
  attempts integer NOT NULL,
  PRIMARY KEY (key, window_start)
);
CREATE INDEX IF NOT EXISTS campus_auth_limits_expiry ON campus_auth_limits (window_start);
