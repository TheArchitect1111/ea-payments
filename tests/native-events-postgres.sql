\set ON_ERROR_STOP on
-- Fixture database only, setup as CI database owner.
INSERT INTO ea_events.event_state VALUES
 ('t1','e1',0,'{"schema":1,"version":0,"config":{"tenantId":"t1","eventId":"e1","merchantAccount":"acct_test"},"orders":[],"outbox":[]}'),
 ('t2','e2',0,'{"schema":1,"version":0,"config":{"tenantId":"t2","eventId":"e2","merchantAccount":"acct_test"},"orders":[],"outbox":[]}');
SET ROLE ea_events_runtime;
SELECT set_config('request.jwt.claims','{"ea_tenant":"t1","ea_event":"e1"}',false);
DO $$
DECLARE n int;
BEGIN
 SELECT count(*) INTO n FROM ea_events.event_state;
 IF n<>1 THEN RAISE EXCEPTION 'tenant read isolation failed'; END IF;
 UPDATE ea_events.event_state SET version=1,state=jsonb_set(state,'{version}','1') WHERE tenant_id='t2';
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'cross tenant write'; END IF;
 UPDATE ea_events.event_state SET version=1,state=jsonb_set(jsonb_set(state,'{version}','1'),'{orders}','[{"id":"o1","paymentReference":"pi_fixture"}]') WHERE tenant_id='t1' AND version=0;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'CAS failed'; END IF;
 UPDATE ea_events.event_state SET version=1,state=jsonb_set(state,'{version}','1') WHERE tenant_id='t1' AND version=0;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'stale CAS accepted'; END IF;
 BEGIN
  UPDATE ea_events.event_state SET version=2,state=jsonb_set(jsonb_set(state,'{version}','2'),'{orders}','[]') WHERE tenant_id='t1';
  RAISE EXCEPTION 'expected removal rejection';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'payment reference removal' THEN RAISE; END IF;
 END;
END $$;
SELECT set_config('request.jwt.claims','{"ea_tenant":"t2","ea_event":"e2"}',false);
DO $$
BEGIN
 BEGIN
 UPDATE ea_events.event_state SET version=1,state=jsonb_set(jsonb_set(state,'{version}','1'),'{orders}','[{"id":"o2","paymentReference":"pi_fixture"}]') WHERE tenant_id='t2';
 RAISE EXCEPTION 'expected cross-event reference rejection';
 EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'payment reference conflict' THEN RAISE; END IF;
 END;
 IF (SELECT version FROM ea_events.event_state WHERE tenant_id='t2')<>0 THEN RAISE EXCEPTION 'failed update persisted'; END IF;
END $$;
RESET ROLE;
SELECT 'PASS: tenant isolation, atomic version guard, payment reference retention and cross-event uniqueness' AS evidence;
