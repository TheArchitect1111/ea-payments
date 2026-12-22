import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessCloseSettlement} from '../lib/close-settlement-admission.mjs';
const cases=[
  [
    "valid deposit",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "ELIGIBLE_FOR_ATOMIC_RECONCILIATION"
  ],
  [
    "valid final after deposit",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_final",
      "stage": "final",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": true
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_final",
      "payment_intent": "pi_test_final",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "final"
      }
    },
    null,
    "ELIGIBLE_FOR_ATOMIC_RECONCILIATION"
  ],
  [
    "exact replay",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    {
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "stage": "deposit",
      "sessionId": "cs_test_fixture",
      "paymentIntent": "pi_test_fixture",
      "amountCents": 50000,
      "currency": "usd",
      "status": "SETTLEMENT_RECORDED",
      "revoked": false
    },
    "REPLAY_EXISTING_RECEIPT"
  ],
  [
    "live provider",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": true,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "non-test environment",
    {
      "environment": "production",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "draft quote",
    {
      "environment": "test",
      "status": "DRAFT",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "unsigned agreement",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": false,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "revoked quote",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": true,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "unpaid complete session",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "unpaid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "open checkout",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "open",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "expired checkout",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "expired",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "missing session ID",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "different session",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_other",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "missing intent",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": null,
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "wrong tenant",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "foreign",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "wrong proposal",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "other",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "wrong record",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "other",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "stale quote",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "wrong stage",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "final"
      }
    },
    null,
    "HOLD"
  ],
  [
    "final without deposit",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_final",
      "stage": "final",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_final",
      "payment_intent": "pi_test_final",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "final"
      }
    },
    null,
    "HOLD"
  ],
  [
    "wrong amount",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 1,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "wrong currency",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "cad",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ],
  [
    "conflicting receipt",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    {
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "stage": "deposit",
      "sessionId": "cs_test_fixture",
      "paymentIntent": "pi_other",
      "amountCents": 50000,
      "currency": "usd",
      "status": "SETTLEMENT_RECORDED",
      "revoked": false
    },
    "HOLD"
  ],
  [
    "revoked receipt",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 50000,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    {
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "stage": "deposit",
      "sessionId": "cs_test_fixture",
      "paymentIntent": "pi_test_fixture",
      "amountCents": 50000,
      "currency": "usd",
      "status": "SETTLEMENT_RECORDED",
      "revoked": true
    },
    "HOLD"
  ],
  [
    "malformed amount",
    {
      "environment": "test",
      "status": "APPROVED_IMMUTABLE",
      "agreementAccepted": true,
      "revoked": false,
      "tenantId": "fictional-ea-tenant",
      "proposalId": "PROP-FICTIONAL",
      "recordId": "fixture-record",
      "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "sessionId": "cs_test_fixture",
      "stage": "deposit",
      "amountCents": 0,
      "currency": "usd",
      "depositSettled": false
    },
    {
      "livemode": false,
      "mode": "payment",
      "status": "complete",
      "payment_status": "paid",
      "id": "cs_test_fixture",
      "payment_intent": "pi_test_fixture",
      "amount_total": 50000,
      "currency": "usd",
      "metadata": {
        "tenantId": "fictional-ea-tenant",
        "proposalId": "PROP-FICTIONAL",
        "airtableRecordId": "fixture-record",
        "revisionSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "paymentStage": "deposit"
      }
    },
    null,
    "HOLD"
  ]
];
for(const [name,e,s,p,want] of cases)test(name,()=>{const got=assessCloseSettlement(e,s,p);assert.equal(got.decision,want);assert.equal(got.fulfillmentAuthorized,false);});
