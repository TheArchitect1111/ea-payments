'use client';

import { useState } from 'react';

export default function ReviewerInvitation() {
  const [launchId, setLaunchId] = useState('');
  const [reviewerEmail, setReviewerEmail] = useState('');
  const [expiresInHours, setExpiresInHours] = useState('2');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function issue() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/ea-guard/marketing/reviewer-invitations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ launchId, reviewerEmail, expiresInHours: Number(expiresInHours) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Invitation could not be issued.');
      setMessage(`One-time invitation sent to ${result.reviewerEmail}; it expires ${new Date(result.expiresAt).toLocaleString()}.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Invitation could not be issued.'); }
    finally { setBusy(false); }
  }
  return <section className="mt-8 rounded-xl border border-[#D8D3C7] bg-white p-5 sm:p-7">
    <h2 className="text-xl font-bold text-[#1B2B4D]">Issue a candidate-bound invitation</h2>
    <p className="mt-2 max-w-3xl text-sm leading-6 text-neutral-600">Only the persisted organization owner can create an invitation. The reviewer must already have an owner-authorized public key; the private key stays under reviewer control.</p>
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-semibold">EACP launch ID<input value={launchId} onChange={(event) => setLaunchId(event.target.value)} className="mt-1 min-h-11 w-full rounded-md border border-neutral-300 px-3 font-normal" /></label>
      <label className="text-sm font-semibold">Registered reviewer email<input type="email" autoComplete="email" value={reviewerEmail} onChange={(event) => setReviewerEmail(event.target.value)} className="mt-1 min-h-11 w-full rounded-md border border-neutral-300 px-3 font-normal" /></label>
      <label className="text-sm font-semibold">Expiry (hours)<select value={expiresInHours} onChange={(event) => setExpiresInHours(event.target.value)} className="mt-1 min-h-11 w-full rounded-md border border-neutral-300 px-3 font-normal">{[1, 2, 4, 8, 24].map((hours) => <option key={hours} value={hours}>{hours}</option>)}</select></label>
    </div>
    <button disabled={busy || !launchId || !reviewerEmail.includes('@')} onClick={issue} className="mt-4 min-h-11 rounded-md bg-[#1B2B4D] px-5 font-semibold text-white disabled:opacity-50">{busy ? 'Creating invitation…' : 'Create and email invitation'}</button>
    <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm text-neutral-700">{message}</p>
  </section>;
}
