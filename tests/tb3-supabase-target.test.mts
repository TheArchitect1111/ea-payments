import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tb3DatabaseUrl } from '../lib/tb3/database-target';

test('preview/local refuse shared production URLs and require the dedicated TB3 target', () => {
  assert.equal(tb3DatabaseUrl({
    VERCEL_ENV: 'preview', NODE_ENV: 'production',
    PEOPLE_SUPABASE_URL: 'https://dwygvwnjjaennksddniu.supabase.co',
  }), null);
  assert.equal(tb3DatabaseUrl({
    NODE_ENV: 'development',
    PEOPLE_SUPABASE_URL: 'https://dwygvwnjjaennksddniu.supabase.co',
  }), null);
  assert.equal(tb3DatabaseUrl({
    VERCEL_ENV: 'preview', TB3_SUPABASE_URL: 'https://tb3-sandbox.supabase.co/',
    PEOPLE_SUPABASE_URL: 'https://dwygvwnjjaennksddniu.supabase.co',
  }), 'https://tb3-sandbox.supabase.co');
});

test('production preserves explicit or established production target selection', () => {
  assert.equal(tb3DatabaseUrl({
    VERCEL_ENV: 'production', TB3_SUPABASE_URL: 'https://tb3-prod.supabase.co/',
    PEOPLE_SUPABASE_URL: 'https://people-prod.supabase.co',
  }), 'https://tb3-prod.supabase.co');
  assert.equal(tb3DatabaseUrl({
    VERCEL_ENV: 'production', PEOPLE_SUPABASE_URL: 'https://people-prod.supabase.co/',
  }), 'https://people-prod.supabase.co');
  assert.equal(tb3DatabaseUrl({
    NODE_ENV: 'production', PEOPLE_SUPABASE_URL: 'https://people-prod.supabase.co',
  }), 'https://people-prod.supabase.co');
  assert.equal(tb3DatabaseUrl({
    VERCEL_ENV: 'production',
  }), 'https://dwygvwnjjaennksddniu.supabase.co');
});
