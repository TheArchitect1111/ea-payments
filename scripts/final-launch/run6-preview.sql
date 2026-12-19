-- Apply only to the disposable Preview PostgreSQL database.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA ea_run6;
REVOKE ALL ON SCHEMA ea_run6 FROM PUBLIC;
GRANT USAGE ON SCHEMA ea_run6 TO ea_legal_runtime;
CREATE TABLE ea_run6.reservations (
 org text NOT NULL, resource text NOT NULL CHECK(resource ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
 request_id uuid NOT NULL, starts timestamptz NOT NULL, ends timestamptz NOT NULL,
 subject text NOT NULL, CHECK(isfinite(starts) AND isfinite(ends) AND starts<ends),
 PRIMARY KEY(org,request_id),
 EXCLUDE USING gist (org WITH =,resource WITH =,tstzrange(starts,ends,'[)') WITH &&)
);
CREATE TABLE ea_run6.checkout (
 org text NOT NULL, subject text NOT NULL, request_id uuid NOT NULL,
 deployment text NOT NULL, offering text NOT NULL, amount integer NOT NULL CHECK(amount BETWEEN 50 AND 500),
 inputs_hash text NOT NULL, sealed text NOT NULL, artifact_hash text NOT NULL,
 session_id text UNIQUE CHECK(session_id LIKE 'cs_test_%'), intent text UNIQUE,
 event_id text UNIQUE, refund_id text UNIQUE, state text NOT NULL DEFAULT 'pending'
 CHECK(state IN ('pending','paid','refunded')),
 CHECK(state='pending' OR (intent IS NOT NULL AND event_id IS NOT NULL)),
 PRIMARY KEY(org,request_id)
);
CREATE TABLE ea_run6.logos (
 org text NOT NULL,subject text NOT NULL,marker text NOT NULL,deployment text NOT NULL,
 destination text NOT NULL,logo bytea,PRIMARY KEY(org,subject,marker,deployment)
);
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['reservations','checkout','logos'] LOOP
 EXECUTE format('ALTER TABLE ea_run6.%I ENABLE ROW LEVEL SECURITY',tab);
 EXECUTE format('ALTER TABLE ea_run6.%I FORCE ROW LEVEL SECURITY',tab);
 EXECUTE format('CREATE POLICY isolated ON ea_run6.%I TO ea_legal_runtime USING
 (org=current_setting(''ea_legal.organization_id'',true) AND org IN (''recEaFactoryPreviewAlpha'',''recEaFactoryPreviewBeta'')
 AND subject=current_setting(''ea_legal.subject'',true))',tab);
 EXECUTE format('GRANT SELECT,INSERT ON ea_run6.%I TO ea_legal_runtime',tab);
 END LOOP;
END $$;
GRANT DELETE ON ea_run6.reservations TO ea_legal_runtime;
GRANT UPDATE(session_id,intent,event_id,refund_id,state) ON ea_run6.checkout TO ea_legal_runtime;
GRANT UPDATE(logo),DELETE ON ea_run6.logos TO ea_legal_runtime;
COMMIT;
