const FORMAT = 'ea-guard-marketing-review-key/v1';
const KDF_ITERATIONS = 310_000;
const SPKI_ED25519_PREFIX = Uint8Array.from([0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00]);

export const MARKETING_REVIEW_CHECKS = Object.freeze([
  { id: 'candidate-binding', label: 'The repository, branch, commit and Preview deployment match the assignment.' },
  { id: 'all-offerings', label: 'The public catalog presents the approved offerings accurately.' },
  { id: 'primary-actions', label: 'Offering actions lead to the expected inquiry or consultation path.' },
  { id: 'responsive-mobile', label: 'The site is readable and usable at mobile width.' },
  { id: 'accessibility', label: 'Navigation, controls, labels and keyboard focus are usable.' },
  { id: 'content-accuracy', label: 'Claims and displayed information are clear and supported.' },
  { id: 'contact-inquiry', label: 'The contact path explains what happens after an inquiry.' },
  { id: 'security-scope', label: 'Checkout and live payment actions remain disabled for this release.' },
]);

function webCrypto(subtle = globalThis.crypto?.subtle) {
  if (!subtle) throw new Error('This browser does not provide secure WebCrypto. Use an up-to-date browser.');
  return subtle;
}

function toBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('The encrypted key file is invalid.');
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

function toPem(bytes) {
  const lines = toBase64(bytes).match(/.{1,64}/g) ?? [];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join('\n')}\n-----END PUBLIC KEY-----\n`;
}

function concat(first, second) {
  const output = new Uint8Array(first.length + second.length);
  output.set(first); output.set(second, first.length);
  return output;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])]));
  }
  return value;
}

export function canonicalMarketingReviewJson(value) {
  return JSON.stringify(canonicalize(value));
}

async function deriveEncryptionKey(passphrase, salt, subtle) {
  const material = await subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations: KDF_ITERATIONS, hash: 'SHA-256' }, material,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function createBrowserMarketingReviewKey(passphrase, cryptoProvider = globalThis.crypto) {
  if (typeof passphrase !== 'string' || passphrase.length < 16 || passphrase.length > 1024) {
    throw new Error('Choose a private-key passphrase of at least 16 characters.');
  }
  const subtle = webCrypto(cryptoProvider?.subtle);
  const pair = await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicRaw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const publicSpki = concat(SPKI_ED25519_PREFIX, publicRaw);
  const privatePkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey));
  const salt = cryptoProvider.getRandomValues(new Uint8Array(16));
  const iv = cryptoProvider.getRandomValues(new Uint8Array(12));
  const key = await deriveEncryptionKey(passphrase, salt, subtle);
  const ciphertext = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, privatePkcs8));
  privatePkcs8.fill(0);
  return {
    publicKeyPem: toPem(publicSpki),
    encryptedPrivateKey: {
      format: FORMAT,
      algorithm: 'Ed25519',
      kdf: 'PBKDF2-SHA-256',
      iterations: KDF_ITERATIONS,
      cipher: 'AES-256-GCM',
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(ciphertext),
    },
  };
}

export async function signBrowserMarketingReview(encryptedPrivateKey, passphrase, statement, cryptoProvider = globalThis.crypto) {
  const subtle = webCrypto(cryptoProvider?.subtle);
  if (typeof encryptedPrivateKey === 'string' && encryptedPrivateKey.length > 8192) throw new Error('The encrypted key file is unexpectedly large.');
  const bundle = typeof encryptedPrivateKey === 'string' ? JSON.parse(encryptedPrivateKey) : encryptedPrivateKey;
  const expectedKeys = ['algorithm', 'cipher', 'ciphertext', 'format', 'iterations', 'iv', 'kdf', 'salt'];
  if (!bundle || bundle.format !== FORMAT || bundle.algorithm !== 'Ed25519' || bundle.kdf !== 'PBKDF2-SHA-256' ||
      bundle.iterations !== KDF_ITERATIONS || bundle.cipher !== 'AES-256-GCM' || Array.isArray(bundle) ||
      Object.keys(bundle).sort().join('|') !== expectedKeys.join('|')) throw new Error('This is not a supported EA Guard reviewer key file.');
  if (!passphrase || passphrase.length > 1024) throw new Error('Enter the private-key passphrase.');
  const salt = fromBase64(bundle.salt); const iv = fromBase64(bundle.iv); const ciphertext = fromBase64(bundle.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 32 || ciphertext.length > 4096) throw new Error('The encrypted key file is invalid.');
  let privatePkcs8;
  try {
    const key = await deriveEncryptionKey(passphrase, salt, subtle);
    privatePkcs8 = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext));
  } catch { throw new Error('Could not unlock this key. Check the passphrase or select the correct encrypted key file.'); }
  try {
    const privateKey = await subtle.importKey('pkcs8', privatePkcs8, { name: 'Ed25519' }, false, ['sign']);
    const signature = new Uint8Array(await subtle.sign({ name: 'Ed25519' }, privateKey, new TextEncoder().encode(canonicalMarketingReviewJson(statement))));
    return { statement, signature: toBase64(signature) };
  } finally { privatePkcs8.fill(0); }
}
