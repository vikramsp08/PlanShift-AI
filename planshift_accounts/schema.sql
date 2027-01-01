-- Only the new schema is written. Original Studio tables remain intact.
CREATE SCHEMA IF NOT EXISTS ps_accounts;
CREATE TABLE IF NOT EXISTS ps_accounts.users (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username text UNIQUE NOT NULL CHECK (username ~ '^[a-z0-9_]{3,24}$'),
    password_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ps_accounts.sessions (
    digest bytea PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES ps_accounts.users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiry ON ps_accounts.sessions(expires_at);
CREATE TABLE IF NOT EXISTS ps_accounts.history (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id bigint NOT NULL REFERENCES ps_accounts.users(id),
    original_id bigint UNIQUE,
    query_text text NOT NULL,
    before_ms double precision NOT NULL CHECK (before_ms > 0 AND before_ms < 'Infinity'),
    after_ms double precision NOT NULL CHECK (after_ms > 0 AND after_ms < 'Infinity'),
    before_plan jsonb,
    after_plan jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS history_by_owner ON ps_accounts.history(owner_id,id DESC);
