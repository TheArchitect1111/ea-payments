-- Disposable Preview only, after run6-preview.sql. Never apply in production.
BEGIN;
CREATE TABLE ea_run6.payment_mfa (
 org text NOT NULL, subject text NOT NULL, release_hash text NOT NULL,
 purpose text NOT NULL CHECK (purpose IN ('writer','reader')),
 nonce_hash text NOT NULL, expires_at timestamptz NOT NULL,
 window_start timestamptz NOT NULL DEFAULT clock_timestamp(),
 issues int NOT NULL DEFAULT 1 CHECK (issues BETWEEN 1 AND 3),
 attempts int NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
 consumed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(org,subject,release_hash,purpose)
);
ALTER TABLE ea_run6.payment_mfa ENABLE ROW LEVEL SECURITY;
ALTER TABLE ea_run6.payment_mfa FORCE ROW LEVEL SECURITY;
CREATE POLICY isolated ON ea_run6.payment_mfa TO ea_legal_runtime USING
 (org=current_setting('ea_legal.organization_id',true)
 AND org IN ('recEaFactoryPreviewAlpha','recEaFactoryPreviewBeta')
 AND subject=current_setting('ea_legal.subject',true));
GRANT SELECT, INSERT, UPDATE(nonce_hash,expires_at,window_start,issues,attempts,consumed)
 ON ea_run6.payment_mfa TO ea_legal_runtime;
COMMIT;
