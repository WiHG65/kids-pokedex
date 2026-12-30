CREATE TABLE IF NOT EXISTS family_accounts (
 id TEXT PRIMARY KEY,
 role TEXT NOT NULL CHECK(role IN ('dohu','minhu')),
 verifier TEXT NOT NULL,
 iv TEXT NOT NULL,
 wrapped TEXT NOT NULL,
 fingerprint TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS account_attempts (
 k TEXT NOT NULL,
 bucket INTEGER NOT NULL,
 n INTEGER NOT NULL,
 PRIMARY KEY(k,bucket)
);
CREATE INDEX IF NOT EXISTS account_attempts_bucket ON account_attempts(bucket);
