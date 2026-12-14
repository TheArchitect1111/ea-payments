-- Isolated schema rehearsal against empty temporary tables for AYF Sandbox yhixbqotpdoxiiosvrrs only.
-- No public publication, grants, membership changes or policy edits. Always roll back.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
CREATE TEMP TABLE connect_cards (LIKE ea_factory_preview.connect_cards INCLUDING CONSTRAINTS) ON COMMIT DROP;
CREATE TEMP TABLE qr_campaigns (LIKE ea_factory_preview.qr_campaigns INCLUDING CONSTRAINTS) ON COMMIT DROP;
DO $check$
DECLARE
  tbl text;
  rel regclass;
  old_rule text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['connect_cards','qr_campaigns'] LOOP
    rel := format('pg_temp.%I',tbl)::regclass;
    EXECUTE format('LOCK TABLE %s IN ACCESS EXCLUSIVE MODE NOWAIT',rel);
    IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=format('ea_factory_preview.%I',tbl)::regclass AND relrowsecurity AND relforcerowsecurity)
       OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=format('ea_factory_preview.%I',tbl)::regclass AND polcmd='*'
         AND pg_get_expr(polqual,polrelid) LIKE '%context_is_valid()%'
         AND pg_get_expr(polqual,polrelid) LIKE '%owner_email%'
         AND pg_get_expr(polqual,polrelid) LIKE '%memberships%'
         AND pg_get_expr(polwithcheck,polrelid) LIKE '%context_is_valid()%'
         AND pg_get_expr(polwithcheck,polrelid) LIKE '%owner_email%'
         AND pg_get_expr(polwithcheck,polrelid) LIKE '%memberships%') THEN
      RAISE EXCEPTION 'Existing ownership and RLS prerequisites missing for %',tbl;
    END IF;
    SELECT pg_get_constraintdef(oid) INTO STRICT old_rule FROM pg_constraint
      WHERE conrelid=rel AND conname=tbl||'_organization_id_check' AND contype='c' AND convalidated;
    IF old_rule IS DISTINCT FROM 'CHECK ((organization_id = ''org_preview_ea-factory-synthetic''::text))' THEN
      RAISE EXCEPTION 'Unexpected starting state for %',tbl;
    END IF;
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I CHECK (organization_id IN (%L,%L,%L))',
      rel,tbl||'_646_check','org_preview_ea-factory-synthetic','org_preview_ea-factory-alpha','org_preview_ea-factory-beta');
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',rel,tbl||'_organization_id_check');
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I',rel,tbl||'_646_check',tbl||'_organization_id_check');
  END LOOP;
END;
$check$;
SELECT conname,pg_get_constraintdef(oid) as result FROM pg_constraint WHERE conrelid IN ('pg_temp.connect_cards'::regclass,'pg_temp.qr_campaigns'::regclass) and conname like '%organization_id_check';
ROLLBACK;
