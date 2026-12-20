#!/usr/bin/env node
import { generateKeyPairSync } from 'node:crypto';
import { homedir } from 'node:os';
import { isAbsolute, relative, resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export function createMarketingReviewKeyPair(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < 16 || passphrase.length > 1024) {
    throw new Error('Choose a local key passphrase of at least 16 characters.');
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    encryptedPrivateKeyPem: privateKey.export({
      type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase,
    }).toString(),
  };
}

function insideHome(path) {
  const relativePath = relative(resolve(homedir()), path);
  return relativePath !== '' && !relativePath.startsWith('..') && !isAbsolute(relativePath);
}

async function readHiddenPassphrase(label) {
  if (!process.stdin.isTTY || !process.stdin.setRawMode) throw new Error('Run this utility in the reviewer’s local interactive terminal.');
  process.stderr.write(`${label}: `);
  process.stdin.setRawMode(true); process.stdin.resume();
  return new Promise((resolvePassphrase, reject) => {
    let value = '';
    const finish = error => {
      process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.removeListener('data', onData); process.stderr.write('\n');
      if (error) reject(error); else resolvePassphrase(value);
    };
    const onData = chunk => {
      for (const byte of chunk) {
        if (byte === 3) return finish(new Error('Key creation cancelled.'));
        if (byte === 13 || byte === 10) return finish();
        if (byte === 8 || byte === 127) value = value.slice(0, -1);
        else if (byte >= 32 && byte <= 126 && value.length < 1024) value += String.fromCharCode(byte);
      }
    };
    process.stdin.on('data', onData);
  });
}

export async function writeMarketingReviewKeyPair(privateKeyPath, publicKeyPath, passphrase) {
  const privatePath = resolve(privateKeyPath);
  const publicPath = resolve(publicKeyPath);
  if (!isAbsolute(privateKeyPath) || !isAbsolute(publicKeyPath) || privatePath === publicPath ||
      !insideHome(privatePath) || !insideHome(publicPath)) {
    throw new Error('Choose two distinct absolute file paths inside your own user profile.');
  }
  const keyPair = createMarketingReviewKeyPair(passphrase);
  try {
    await writeFile(privatePath, keyPair.encryptedPrivateKeyPem, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    try {
      await writeFile(publicPath, keyPair.publicKeyPem, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    } catch (error) {
      // Do not leave an orphaned private key if the public file cannot be created.
      const { unlink } = await import('node:fs/promises');
      await unlink(privatePath).catch(() => {});
      throw error;
    }
  } catch (error) {
    if (error?.code === 'EEXIST') throw new Error('A selected key file already exists; choose new file names.');
    throw error;
  }
  return { privateKeyPath: privatePath, publicKeyPath: publicPath, publicKeyPem: keyPair.publicKeyPem };
}

async function main() {
  const [, , privateKeyPath, publicKeyPath] = process.argv;
  if (!privateKeyPath || !publicKeyPath || process.argv.length !== 4) {
    process.stderr.write('Usage: node scripts/eacp/create-marketing-review-keypair.mjs <absolute-private-key-path> <absolute-public-key-path>\n');
    process.exitCode = 2; return;
  }
  const first = await readHiddenPassphrase('Choose reviewer private-key passphrase');
  const confirm = await readHiddenPassphrase('Confirm reviewer private-key passphrase');
  if (first !== confirm) throw new Error('Passphrases do not match.');
  const result = await writeMarketingReviewKeyPair(privateKeyPath, publicKeyPath, first);
  process.stdout.write(`Encrypted private key saved locally: ${result.privateKeyPath}\n`);
  process.stdout.write(`Public key saved locally: ${result.publicKeyPath}\n`);
  process.stdout.write(result.publicKeyPem);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : 'Key creation failed.'}\n`); process.exitCode = 1; });
}
