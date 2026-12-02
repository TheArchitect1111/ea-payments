import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendTb3BookingNotice } from '../lib/tb3/booking-notification';
import type { sendEmail } from '@ea/portal-chassis/email';

type EmailPayload = Parameters<typeof sendEmail>[0];
const fakeSend = (fn: (input: EmailPayload) => void): typeof sendEmail =>
  async (input) => {
    fn(input);
    return { id: 'synthetic-message' };
  };

test('TB3 notifications do not use an unapproved recipient', async () => {
  let sends = 0;
  const result = await sendTb3BookingNotice('synthetic-only', {
    recipient: undefined,
    send: fakeSend(() => { sends++; }),
  });
  assert.equal(result, 'not_configured');
  assert.equal(sends, 0);
});

test('TB3 notifications carry no customer PII or paid confirmation', async () => {
  const messages: EmailPayload[] = [];
  const result = await sendTb3BookingNotice('synthetic-test', {
    recipient: 'owner@example.com',
    send: fakeSend((message) => { messages.push(message); }),
  });
  assert.equal(result, 'sent');
  assert.equal(messages.length, 1);
  const [sent] = messages;
  assert.ok(sent);
  assert.equal(sent.to, 'owner@example.com');
  assert.match(sent.subject, /New inquiry/);
  assert.match(sent.html, /private TB3 HQ/);
  assert.doesNotMatch(sent.html, /synthetic-test|paid successfully|your booking is confirmed/i);
});

test('Email transport failures never falsely report the inquiry was lost', async () => {
  const result = await sendTb3BookingNotice('synthetic-only', {
    recipient: 'owner@example.com',
    send: fakeSend(() => { throw Error('simulated delivery unavailable'); }),
  });
  assert.equal(result, 'failed');
});
