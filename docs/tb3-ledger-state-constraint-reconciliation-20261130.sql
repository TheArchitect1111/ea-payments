-- TB3 RELEASE CANDIDATE ONLY. NOT AUTOMATICALLY APPLIED.
-- Review with a database owner and execute only in an approved maintenance window.
-- Current production ledger state constraint permits creating, created, paid, hold.
-- Application/schema preflight additionally expects refunded and failed.
-- Do not run without separately verifying backup/rollback, active sessions, and approval.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $migration$
DECLARE
  actual_def text;
  order_count bigint;
BEGIN
  SELECT pg_get_constraintdef(c.oid) INTO actual_def
    FROM pg_constraint c
   WHERE c.conrelid = 'public.tb3_paypal_orders'::regclass
     AND c.conname = 'tb3_paypal_orders_payload_check2'
     AND c.contype = 'c';
  IF actual_def IS NULL
     OR actual_def NOT LIKE '%creating%'
     OR actual_def NOT LIKE '%created%'
     OR actual_def NOT LIKE '%paid%'
     OR actual_def NOT LIKE '%hold%'
     OR actual_def LIKE '%refunded%'
     OR actual_def LIKE '%failed%' THEN
    RAISE EXCEPTION 'TB3 ledger state constraint differs; abort review-only migration';
  END IF;
  SELECT count(*) INTO order_count FROM public.tb3_paypal_orders;
  IF order_count <> 0 THEN
    RAISE EXCEPTION 'TB3 ledger has % orders; abort zero-row migration', order_count;
  END IF;
END
$migration$;

ALTER TABLE public.tb3_paypal_orders
  DROP CONSTRAINT tb3_paypal_orders_payload_check2;
ALTER TABLE public.tb3_paypal_orders
  ADD CONSTRAINT tb3_paypal_orders_payload_check2 CHECK (
    (payload ->> 'state') = ANY
      (ARRAY['creating', 'created', 'paid', 'hold', 'refunded', 'failed'])
  );

-- Transactional verification: the state set must be present before COMMIT.
DO $verify$
DECLARE
  actual text;
BEGIN
  SELECT pg_get_constraintdef(c.oid) INTO actual
    FROM pg_constraint c
   WHERE c.conrelid = 'public.tb3_paypal_orders'::regclass
     AND c.conname = 'tb3_paypal_orders_payload_check2';
  IF actual IS NULL OR actual NOT LIKE '%refunded%' OR actual NOT LIKE '%failed%' THEN
    RAISE EXCEPTION 'TB3 state constraint verification failed';
  END IF;
END
$verify$;
COMMIT;
