'use client';

import { useState } from 'react';
import { createBrowserMarketingReviewKey } from '@/lib/marketing-review-browser-crypto.mjs';

function downloadJson(value: unknown, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function MarketingReviewerKeySetup() {
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function createKey() {
    setBusy(true); setMessage('');
    try {
      if (!window.isSecureContext) throw new Error('Open this page through the protected HTTPS Preview.');
      if (passphrase !== confirm) throw new Error('The passphrases do not match.');
      const result = await createBrowserMarketingReviewKey(passphrase);
      downloadJson(result.encryptedPrivateKey, 'ea-guard-marketing-review-private.encrypted.json');
      setPublicKey(result.publicKeyPem); setPassphrase(''); setConfirm('');
      setMessage('Your encrypted private-key file was created in your browser. Only share the public key below with the EA owner.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not create the reviewer key.'); }
    finally { setBusy(false); }
  }
  async function copyPublicKey() {
    try { await navigator.clipboard.writeText(publicKey); setMessage('Public key copied. Share it with the EA owner through the approved private channel.'); }
    catch { setMessage('Copy was unavailable. Select and copy the public key text.'); }
  }
  return <main className="mx-auto min-h-screen max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
    <header className="mb-5 rounded-2xl bg-slate-950 p-5 text-white sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-200">EA Guard · Independent reviewer</p>
      <h1 className="mt-2 text-2xl font-semibold">Welcome to the marketing review</h1>
      <p className="mt-3 text-sm leading-6 text-slate-200">You will inspect one exact protected Preview, record what you find, and choose approve, reject, or request corrections. Your decision is bound to that deployment and verified before it is stored in EACP.</p>
    </header>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <h2 className="text-lg font-semibold text-slate-950">Prepare your independent signing key</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">Create this key in your browser before enrollment. The private key is encrypted locally and downloaded to your device. It is never uploaded. Keep the file and passphrase private; give the EA owner only the public key.</p>
      <label className="mt-5 block text-sm font-medium" htmlFor="review-key-passphrase">Private-key passphrase</label>
      <input id="review-key-passphrase" type="password" autoComplete="new-password" minLength={16} value={passphrase} onChange={event => setPassphrase(event.target.value)} className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-base" />
      <label className="mt-4 block text-sm font-medium" htmlFor="review-key-confirm">Confirm passphrase</label>
      <input id="review-key-confirm" type="password" autoComplete="new-password" minLength={16} value={confirm} onChange={event => setConfirm(event.target.value)} className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-base" />
      <button type="button" onClick={createKey} disabled={busy || passphrase.length < 16 || passphrase !== confirm} className="mt-5 min-h-12 w-full rounded-lg bg-indigo-700 px-4 font-semibold text-white disabled:opacity-50">{busy ? 'Creating key in this browser…' : 'Create encrypted reviewer key'}</button>
      {publicKey && <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <h3 className="font-semibold text-emerald-950">Public key for the EA owner</h3>
        <label className="sr-only" htmlFor="review-public-key">Reviewer public key</label>
        <textarea id="review-public-key" readOnly value={publicKey} rows={6} className="mt-3 w-full rounded-lg border border-emerald-200 bg-white p-3 font-mono text-xs" />
        <button type="button" onClick={copyPublicKey} className="mt-3 min-h-11 rounded-lg border border-emerald-300 bg-white px-4 text-sm font-semibold text-emerald-950">Copy public key</button>
      </div>}
      <p role="status" aria-live="polite" className="mt-4 min-h-6 text-sm text-slate-700">{message}</p>
      <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Next: send the public key and the EA email you will use for OTP to the owner through the approved private channel. The owner registers the public key in Preview and emails a one-use candidate invitation. No reviewer role is granted until you complete OTP.</p>
    </section>
  </main>;
}
