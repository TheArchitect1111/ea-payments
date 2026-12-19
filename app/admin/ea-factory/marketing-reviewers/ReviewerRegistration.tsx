'use client';

import { useState } from 'react';
import type { EACPMarketingReviewerRecord } from '@/lib/eacp-store';

export default function ReviewerRegistration({
  actorEmail,
  initialReviewers,
}: {
  actorEmail: string;
  initialReviewers: EACPMarketingReviewerRecord[];
}) {
  const [keyId, setKeyId] = useState('');
  const [reviewers, setReviewers] = useState(initialReviewers);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const current = reviewers.find(item => item.reviewerId === actorEmail.toLowerCase() && item.status === 'active');

  async function register() {
    setPending(true);
    setMessage('');
    try {
      const response = await fetch('/api/ea-guard/marketing/reviewers', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyId }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setMessage(payload.error ?? 'Reviewer registration failed.');
        return;
      }
      setReviewers(previous => [payload.reviewer, ...previous.filter(item => item.reviewerId !== payload.reviewer.reviewerId)]);
      setMessage('Trusted public key registered for this authenticated account. Private keys are never uploaded.');
    } catch {
      setMessage('Reviewer registration is unavailable.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl space-y-5 border border-neutral-200 bg-white p-6 shadow-sm">
      <div>
        <h2 className="text-xl font-black text-[#1B2B4D]">Register your marketing reviewer key</h2>
        <p className="mt-2 text-sm leading-6 text-neutral-600">
          Registration is bound to your authenticated account. An EA administrator must first provision your public key and key ID in the trusted reviewer configuration. Never upload or paste a private key here.
        </p>
      </div>
      <p className="rounded bg-[#FAF8F3] p-3 text-sm text-neutral-700">Signed-in reviewer: <strong>{actorEmail}</strong></p>
      {current ? (
        <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          Registered key {current.keyId} · {current.publicKeyFingerprint}
        </div>
      ) : null}
      <label className="block text-sm font-semibold text-neutral-700">
        Trusted key ID
        <input
          value={keyId}
          onChange={event => setKeyId(event.target.value)}
          autoComplete="off"
          className="mt-2 w-full border border-neutral-300 px-3 py-2 font-mono text-sm"
          placeholder="marketing-reviewer-key-v1"
        />
      </label>
      <button
        type="button"
        onClick={register}
        disabled={pending || !keyId.trim()}
        className="bg-[#1B2B4D] px-4 py-3 text-xs font-black uppercase tracking-wider text-white disabled:opacity-50"
      >
        {pending ? 'Registering...' : 'Register trusted key'}
      </button>
      {message ? <p role="status" className="text-sm text-neutral-700">{message}</p> : null}
      <h3 className="pt-3 text-sm font-black uppercase tracking-wide text-[#1B2B4D]">Registered reviewers</h3>
      {reviewers.length ? (
        <ul className="space-y-2 text-sm text-neutral-600">
          {reviewers.map(item => <li key={`${item.reviewerId}:${item.keyId}`}>{item.reviewerId} · {item.keyId} · {item.status} · {item.publicKeyFingerprint}</li>)}
        </ul>
      ) : <p className="text-sm text-neutral-500">No trusted reviewers are registered in this EACP scope.</p>}
    </section>
  );
}
