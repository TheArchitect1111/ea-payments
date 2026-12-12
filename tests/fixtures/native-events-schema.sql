-- Candidate schema for isolated PostgreSQL verification ONLY; not a deployed migration.
-- The runtime role is non-login and must be assigned only to a trusted server transport.
CREATE ROLE ea_events_runtime NOLOGIN NOBYPASSRLS;
CREATE SCHEMA ea_events;
REVOKE ALL ON SCHEMA ea_events FROM PUBLIC;
CREATE TABLE ea_events.event_state (
 tenant_id text NOT NULL, event_id text NOT NULL, version bigint NOT NULL CHECK(version>=0),
 state jsonb NOT NULL, PRIMARY KEY(tenant_id,event_id),
 CHECK((state->'config'->>'tenantId'=tenant_id AND state->'config'->>'eventId'=event_id
   AND (state->>'version')::bigint=version AND state->>'schema'='1'
   AND jsonb_typeof(state->'orders')='array' AND jsonb_typeof(state->'outbox')='array') IS TRUE),
 CHECK(octet_length(state::text)<=8388608)
);
CREATE TABLE ea_events.payment_reference (
 merchant text NOT NULL, reference text NOT NULL, tenant_id text NOT NULL,
 event_id text NOT NULL, order_id text NOT NULL,
 PRIMARY KEY(merchant,reference),
 FOREIGN KEY(tenant_id,event_id) REFERENCES ea_events.event_state(tenant_id,event_id)
);
-- The gateway verifies the signed JWT and sets request.jwt.claims. No browser receives
-- ea_events_runtime credentials. The tenant/event claims are set by trusted server authorization.
CREATE FUNCTION ea_events.scope_matches(t text,e text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT COALESCE((NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'ea_tenant')=t
 AND (NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'ea_event')=e,false)
 $$;
REVOKE ALL ON FUNCTION ea_events.scope_matches(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ea_events.scope_matches(text,text) TO ea_events_runtime;
ALTER TABLE ea_events.event_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE ea_events.payment_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE ea_events.event_state FORCE ROW LEVEL SECURITY;
ALTER TABLE ea_events.payment_reference FORCE ROW LEVEL SECURITY;
CREATE POLICY event_read ON ea_events.event_state FOR SELECT TO ea_events_runtime USING(ea_events.scope_matches(tenant_id,event_id));
CREATE POLICY event_update ON ea_events.event_state FOR UPDATE TO ea_events_runtime
 USING(ea_events.scope_matches(tenant_id,event_id)) WITH CHECK(ea_events.scope_matches(tenant_id,event_id));
CREATE POLICY ref_read ON ea_events.payment_reference FOR SELECT TO ea_events_runtime USING(ea_events.scope_matches(tenant_id,event_id));
CREATE POLICY ref_insert ON ea_events.payment_reference FOR INSERT TO ea_events_runtime WITH CHECK(ea_events.scope_matches(tenant_id,event_id));
REVOKE ALL ON ALL TABLES IN SCHEMA ea_events FROM PUBLIC;
GRANT USAGE ON SCHEMA ea_events TO ea_events_runtime;
GRANT SELECT,UPDATE(version,state) ON ea_events.event_state TO ea_events_runtime;
GRANT SELECT,INSERT ON ea_events.payment_reference TO ea_events_runtime;
CREATE FUNCTION ea_events.guard_transition() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE o jsonb; prior jsonb; owner_row ea_events.payment_reference%ROWTYPE; ref text;
BEGIN
 IF NEW.version<>OLD.version+1 OR NEW.state->'config' IS DISTINCT FROM OLD.state->'config'
 THEN RAISE EXCEPTION 'invalid event transition'; END IF;
 -- An accepted payment cannot be erased or changed in a later snapshot.
 FOR prior IN SELECT value FROM jsonb_array_elements(OLD.state->'orders') LOOP
  IF prior->>'paymentReference' IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM jsonb_array_elements(NEW.state->'orders') AS item
    WHERE item->>'id'=prior->>'id' AND item->>'paymentReference'=prior->>'paymentReference'
  ) THEN RAISE EXCEPTION 'payment reference removal'; END IF;
 END LOOP;
 FOR o IN SELECT value FROM jsonb_array_elements(NEW.state->'orders') LOOP
  ref:=o->>'paymentReference';
  IF ref IS NOT NULL THEN
   IF COALESCE(o->>'id','')='' THEN RAISE EXCEPTION 'missing order identity'; END IF;
   INSERT INTO ea_events.payment_reference(merchant,reference,tenant_id,event_id,order_id)
   VALUES(NEW.state->'config'->>'merchantAccount',ref,NEW.tenant_id,NEW.event_id,o->>'id')
   ON CONFLICT(merchant,reference) DO NOTHING;
   SELECT * INTO owner_row FROM ea_events.payment_reference
    WHERE merchant=NEW.state->'config'->>'merchantAccount' AND reference=ref;
   IF NOT FOUND OR owner_row.tenant_id<>NEW.tenant_id OR owner_row.event_id<>NEW.event_id
     OR owner_row.order_id<>o->>'id' THEN RAISE EXCEPTION 'payment reference conflict'; END IF;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ea_events.guard_transition() FROM PUBLIC;
CREATE TRIGGER guard_event_transition BEFORE UPDATE ON ea_events.event_state
 FOR EACH ROW EXECUTE FUNCTION ea_events.guard_transition();
