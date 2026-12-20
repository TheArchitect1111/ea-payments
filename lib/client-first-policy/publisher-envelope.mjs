import { artifactSha256 } from './gate.mjs';

const schema = 'ea-proposal-email-v1';
const channels = new Set(['admin', 'ctp']);
const fields = ['organizationId','proposalId','revision','channel','from','to','replyTo','subject','html','text'];
const maxBytes = 512 * 1024;
const nonblank = v => typeof v === 'string' && v.trim() !== '';
const token = v => nonblank(v) && v.length <= 200 && !/[\x00-\x20\x7f]/u.test(v);
const mailbox = v => typeof v === 'string' && v.length <= 254 &&
  /^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/iu.test(v);

function invalid() {
  throw new TypeError('PROPOSAL_PUBLISHER_ENVELOPE_INVALID');
}

/**
 * Encode the fully resolved outgoing message before independent review.
 * V1 supports one bare sender and recipient, no BCC/CC/attachments/implicit
 * values. Rendering, sender selection and reply-to selection happen upstream.
 * This module is a pure data contract: no connector, queue, mutation or send.
 */
export function encodeProposalEmailEnvelope(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== fields.length ||
      !fields.every(k => Object.hasOwn(input,k))) invalid();
  const { organizationId, proposalId, revision, channel, from, to, replyTo, subject, html, text } = input;
  if (![organizationId,proposalId,revision].every(token) || !channels.has(channel) ||
      !mailbox(from) || !mailbox(to) || (replyTo !== null && !mailbox(replyTo)) ||
      !nonblank(subject) || subject.length > 250 || /[\x00-\x1f\x7f]/u.test(subject) ||
      !nonblank(html) || (text !== null && !nonblank(text))) invalid();
  const bytes = Buffer.from(JSON.stringify({ schema,organizationId,proposalId,revision,channel,from,to,replyTo,subject,html,text }), 'utf8');
  if (bytes.length > maxBytes) invalid();
  return bytes;
}

/**
 * At queue/consumer readback, pass the digest and scope read from the trusted
 * durable approval, not request data. This check is not authorization or a
 * replacement for the transactional compare-and-queue.
 */
export function readReviewedProposalEmail(bytes, approval) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > maxBytes ||
      !approval || !/^[a-f0-9]{64}$/u.test(approval.artifactSha256 ?? '')) invalid();
  const copy = Buffer.from(bytes);
  if (artifactSha256(copy) !== approval.artifactSha256) invalid();
  let value;
  try { value = JSON.parse(copy.toString('utf8')); } catch { invalid(); }
  if (!value || value.schema !== schema) invalid();
  const { schema: ignored, ...envelope } = value;
  if (!copy.equals(encodeProposalEmailEnvelope(envelope))) invalid();
  if (['organizationId','proposalId','revision','channel'].some(k => envelope[k] !== approval[k])) invalid();
  return Object.freeze(envelope);
}
