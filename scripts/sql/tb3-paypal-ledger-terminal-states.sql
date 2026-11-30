-- Apply separately to an existing TB3 ledger after confirming the target database.
-- Retains the existing table, data, RLS, grants, and provider identity constraints.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE public.tb3_paypal_orders
  DROP CONSTRAINT tb3_paypal_orders_payload_check2,
  ADD CONSTRAINT tb3_paypal_orders_payload_check2
    CHECK (payload->>'state' IN ('creating','created','paid','hold','refunded','failed'));
COMMIT;
