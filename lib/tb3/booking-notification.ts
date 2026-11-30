/**
 * Optional, owner-approved TB3 new-inquiry notification.
 * The explicitly approved TB3 recipient is info@tb3.online. An environment
 * override is optional; missing mail transport must not invalidate a saved lead.
 * The message intentionally excludes customer PII; authorized staff open HQ.
 */
import { sendEmail } from '@ea/portal-chassis/email';

export type Tb3BookingNoticeResult = 'sent' | 'not_configured' | 'failed';
export type Tb3BookingNoticeDeps = {
  send: typeof sendEmail;
  recipient: string | undefined;
};
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function sendTb3BookingNotice(
  requestId: string,
  deps: Tb3BookingNoticeDeps = {
    send: sendEmail,
    recipient: process.env.TB3_BOOKING_NOTIFICATION_EMAIL?.trim() || 'info@tb3.online',
  },
): Promise<Tb3BookingNoticeResult> {
  const recipient = deps.recipient?.trim();
  if (!recipient || !emailPattern.test(recipient)) return 'not_configured';

  // No names, phone numbers, addresses or untrusted HTML enter mail/logs.
  // This is an alert, not a payment confirmation or evidence of a successful order.
  try {
    await deps.send({
      to: recipient,
      subject: 'TB3: New inquiry received',
      html: '<!doctype html><html><body><h1>New TB3 inquiry</h1><p>A new booking or partnership inquiry was received. Sign in to the authorized TB3 HQ to review the opportunity.</p><p><a href="https://tb3.online/tarris/future">Open private TB3 HQ</a></p><p>This is not a confirmed booking or merchandise order.</p></body></html>',
    });
    return 'sent';
  } catch {
    // Stored opportunity is authoritative; never tell the submitter it was lost.
    // Operators must check the HQ for inquiries if mail delivery is unavailable.
    console.warn('TB3 booking notice delivery unavailable');
    return 'failed';
  }
}
