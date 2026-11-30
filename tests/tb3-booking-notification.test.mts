import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendTb3BookingNotice } from '../lib/tb3/booking-notification';
import type { sendEmail } from '@ea/portal-chassis/email';

const fakeSend = (fn: (input: { to: string; subject: string; html: string }) => Promise<void>) =>
  fn as typeof sendEmail;

test('TB3 notifications do not use an unapproved recipient', async () => {
  let sends = 0;
  const result = await sendTb3BookingNotice('synthetic-only', {
    recipient: undefined,
    send: fakeSend(async () => { sends++; }),
  });
  assert.equal(result, 'not_configured');
  assert.equal(sends, 0);
});

test('TB3 notifications carry no customer PII or paid confirmation', async () => {
  let sent: { to: string; subject: string; html: string } | null = null;
  const result = await sendTb3BookingNotice('synthetic-test', {
    recipient: 'owner@example.com',
    send: fakeSend(async message => { sent = message; }),
  });
  assert.equal(result, 'sent');
  assert.ok(sent);
  assert.equal(sent!.to, 'owner@example.com');
  assert.match(sent!.subject, /New inquiry/);
  assert.match(sent!.html, /private TB3 HQ/);
  assert.doesNotMatch(sent!.html, /synthetic-test|paid successfully|your booking is confirmed/i);
});

test('Email transport failures never falsely report the inquiry was lost', async () => {
  const result = await sendTb3BookingNotice('synthetic-only', {
    recipient: 'owner@example.com',
    send: fakeSend(async () => { throw Error('simulated delivery unavailable'); }),
  });
  assert.equal(result, 'failed');
});
