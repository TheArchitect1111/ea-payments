#!/usr/bin/env node
import { createPrivateKey, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REVIEW_VERSION = 'ea-guard-marketing-review/v1';
const STATEMENT_KEYS = ['candidate', 'decision', 'keyId', 'launchId', 'reviewedAt', 'reviewerId', 'version'];
const CANDIDATE_KEYS = ['branch', 'commitSha', 'deploymentId', 'deploymentUrl', 'repository'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEY_ID = /^[A-Za-z0-9._:-]{1,96}$/;

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}

function exactKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).sort().join('\n') === [...keys].sort().join('\n');
}

function validate(statement, now = Date.now()) {
  if (!exactKeys(statement, STATEMENT_KEYS) || statement.version !== REVIEW_VERSION ||
      statement.decision !== 'approved' || !EMAIL.test(String(statement.reviewerId || '')) ||
      statement.reviewerId !== statement.reviewerId.trim().toLowerCase() ||
      !KEY_ID.test(String(statement.keyId || '')) || typeof statement.launchId !== 'string' || !statement.launchId.trim()) {
    throw new Error('Review statement does not match the EA Guard marketing review contract.');
  }
  if (!exactKeys(statement.candidate, CANDIDATE_KEYS)) throw new Error('Candidate binding fields do not match the review contract.');
  const candidate = statement.candidate;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(candidate.repository) ||
      !/^[A-Za-z0-9._/-]{1,160}$/.test(candidate.branch) || !/^[a-f0-9]{40}$/i.test(candidate.commitSha) ||
      !/^[A-Za-z0-9_-]{4,128}$/.test(candidate.deploymentId)) throw new Error('Candidate binding is invalid.');
  let url;
  try { url = new URL(candidate.deploymentUrl); } catch { throw new Error('Candidate deployment URL is invalid.'); }
  if (url.protocol !== 'https:' || !(url.hostname.endsWith('.vercel.app') || url.hostname === 'efficiencyarchitects.online' || url.hostname.endsWith('.efficiencyarchitects.online')) || url.username || url.password || url.search || url.hash) {
    throw new Error('Candidate deployment URL is outside the approved HTTPS host set.');
  }
  const reviewedAt = Date.parse(statement.reviewedAt);
  if (typeof statement.reviewedAt !== 'string' || !Number.isFinite(reviewedAt) || new Date(reviewedAt).toISOString() !== statement.reviewedAt || reviewedAt > now + 5 * 60_000 || now - reviewedAt > 24 * 60 * 60_000) {
    throw new Error('Review timestamp must be a valid UTC timestamp within the preceding 24 hours.');
  }
}

async function readHiddenPassphrase() {
  if (!process.stdin.isTTY || !process.stdin.setRawMode) throw new Error('Run this signer in a local interactive terminal; piped passphrases are not accepted.');
  process.stderr.write('Private-key passphrase: ');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolvePassphrase, reject) => {
    let value = '';
    const finish = error => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener('data', onData);
      process.stderr.write('\n');
      if (error) reject(error);
      else resolvePassphrase(value);
    };
    const onData = chunk => {
      for (const byte of chunk) {
        if (byte === 3) return finish(new Error('Signing cancelled.'));
        if (byte === 13 || byte === 10) return finish();
        if (byte === 8 || byte === 127) value = value.slice(0, -1);
        else if (byte >= 32 && byte <= 126 && value.length < 1024) value += String.fromCharCode(byte);
      }
    };
    process.stdin.on('data', onData);
  });
}

export async function signMarketingReviewFile(statementPath, keyPath) {
  const statementFile = resolve(statementPath);
  const privateKeyFile = resolve(keyPath);
  if (!isAbsolute(statementFile) || !isAbsolute(privateKeyFile)) throw new Error('Input paths must resolve to local absolute paths.');
  const statement = JSON.parse(await readFile(statementFile, 'utf8'));
  validate(statement);
  const passphrase = await readHiddenPassphrase();
  let privateKey;
  try { privateKey = createPrivateKey({ key: await readFile(privateKeyFile), passphrase }); }
  catch { throw new Error('Could not unlock the local private key. No key material was changed or transmitted.'); }
  return createMarketingReviewEnvelope(statement, privateKey);
}

export function createMarketingReviewEnvelope(statement, privateKeyInput, now = Date.now()) {
  validate(statement, now);
  const privateKey = privateKeyInput?.type === 'private'
    ? privateKeyInput
    : createPrivateKey(privateKeyInput);
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Only Ed25519 private keys are accepted.');
  const signature = sign(null, Buffer.from(JSON.stringify(canonical(statement)), 'utf8'), privateKey).toString('base64');
  return { statement, signature };
}

async function main() {
  const [, , command, statementPath, keyPath] = process.argv;
  if (command !== 'sign' || !statementPath || !keyPath || process.argv.length !== 5) {
    process.stderr.write('Usage: node scripts/eacp/sign-marketing-review.mjs sign <statement.json> <encrypted-private-key.pem>\n');
    process.exitCode = 2;
    return;
  }
  const envelope = await signMarketingReviewFile(statementPath, keyPath);
  process.stdout.write(`${JSON.stringify(envelope, null, 2)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Signing failed.'}\n`);
    process.exitCode = 1;
  });
}

