'use client';

import { useState } from 'react';

export default function MarketingReviewerEnrollmentForm({ invitation }: { invitation: string }) {
  const [email, setEmail] = useState('');
  const [pendingToken, setPendingToken] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function requestCode() {
    setBusy(true); setMessage('');
    try {
      const next = `/review/marketing/enroll?invitation=${encodeURIComponent(invitation)}`;
      const response = await fetch('/api/auth/magic-link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, realm: 'admin', next }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not send the verification code.');
      setPendingToken(result.pendingToken); setMessage(`A one-time code was sent to ${result.maskedEmail}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Enrollment failed.'); }
    finally { setBusy(false); }
  }
  async function enroll() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/auth/verify-2fa', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pendingToken, code }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Enrollment failed.');
      window.location.assign(result.next || '/review/marketing');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Enrollment failed.'); }
    finally { setBusy(false); }
  }
  if (!invitation || invitation.length > 256) return <main className="mx-auto max-w-lg p-6"><h1 className="text-2xl font-semibold">Invitation unavailable</h1><p className="mt-3">This invitation is missing or invalid. Ask the EA owner to issue a current invitation.</p></main>;
  return <main className="mx-auto min-h-screen max-w-lg px-4 py-8 sm:py-14">
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-wide text-indigo-700">EA Guard · Independent reviewer</p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-950">Secure reviewer enrollment</h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">Use the email address authorized for this invitation. Sign-in uses EA&apos;s existing email verification. Enrollment grants access only to the assigned candidate.</p>
      <p className="mt-3 text-sm leading-6 text-slate-600">Before continuing, prepare your encrypted signing key in your browser. You can create it without terminal commands, then send only the public key to the EA owner.</p>
      <a href="/review/marketing/prepare" className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-indigo-300 px-4 text-sm font-semibold text-indigo-800">Prepare reviewer key in browser</a>
      <label className="mt-6 block text-sm font-medium text-slate-800" htmlFor="reviewer-email">Authorized reviewer email</label>
      <input id="reviewer-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-base" />
      {!pendingToken ? <button disabled={busy || !email.includes('@')} onClick={requestCode} className="mt-4 min-h-12 w-full rounded-lg bg-indigo-700 px-4 font-semibold text-white disabled:opacity-50">{busy ? 'Sending code…' : 'Send verification code'}</button> : <>
        <label className="mt-4 block text-sm font-medium text-slate-800" htmlFor="reviewer-code">6-digit verification code</label>
        <input id="reviewer-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-base tracking-[0.3em]" />
        <button disabled={busy || code.length !== 6} onClick={enroll} className="mt-4 min-h-12 w-full rounded-lg bg-indigo-700 px-4 font-semibold text-white disabled:opacity-50">{busy ? 'Verifying invitation…' : 'Verify and enroll'}</button>
      </>}
      <p role="status" aria-live="polite" className="mt-4 min-h-6 text-sm text-slate-700">{message}</p>
      <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">The invitation is one-use and expires. Your signing private key is never requested or uploaded here.</p>
    </section>
  </main>;
}
