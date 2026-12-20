'use client';

import { useEffect, useState } from 'react';

const DECISIONS = [
  { id: 'approved', label: 'Approve' },
  { id: 'rejected', label: 'Reject' },
  { id: 'revision-requested', label: 'Request Revision' },
] as const;

export default function ApprovalActions({
  launchId,
  requiresIndependentReview = false,
}: {
  launchId: string;
  requiresIndependentReview?: boolean;
}) {
  const [reviewerName, setReviewerName] = useState('EA Reviewer');
  const [comments, setComments] = useState('');
  const [independentReviewJson, setIndependentReviewJson] = useState('');
  const [pending, setPending] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!requiresIndependentReview) return;
    let active = true;
    fetch(`/api/ea-guard/marketing/reviewer-invitations?launchId=${encodeURIComponent(launchId)}`, { cache: 'no-store' })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok || !active) return;
        const assignment = payload.assignments?.find((item: { status: string; decision_json?: unknown }) => item.status === 'decided' && item.decision_json);
        if (assignment?.decision_json) setIndependentReviewJson(JSON.stringify(assignment.decision_json, null, 2));
      }).catch(() => {});
    return () => { active = false; };
  }, [launchId, requiresIndependentReview]);

  async function submit(decision: (typeof DECISIONS)[number]['id']) {
    let independentReview: unknown;
    if (decision === 'approved' && requiresIndependentReview) {
      try {
        independentReview = JSON.parse(independentReviewJson);
      } catch {
        setMessage('Paste the complete signed EA Guard attestation JSON before approving this candidate.');
        return;
      }
    }
    setPending(decision);
    setMessage('');
    const response = await fetch(`/api/ea-factory/launch/${launchId}/approval`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, reviewerName, comments, ...(independentReview ? { independentReview } : {}) }),
    });
    const payload = await response.json();
    if (!response.ok) {
      setMessage(payload.error ?? 'Approval update failed.');
      setPending('');
      return;
    }
    setMessage(`Updated: ${payload.launch.status.replaceAll('-', ' ')}`);
    window.location.reload();
  }

  return (
    <div className="mt-5 space-y-3 border-t border-neutral-200 pt-4">
      {!requiresIndependentReview ? (
        <input
          value={reviewerName}
          onChange={(event) => setReviewerName(event.target.value)}
          className="w-full border border-neutral-200 bg-[#FAF8F3] px-3 py-2 text-sm outline-none"
          placeholder="Reviewer name"
        />
      ) : null}
      {requiresIndependentReview ? (
        <label className="block text-xs font-bold uppercase tracking-wide text-neutral-600">
          Independently signed EA Guard attestation (JSON)
          <textarea
            value={independentReviewJson}
            onChange={event => setIndependentReviewJson(event.target.value)}
            className="mt-2 h-44 w-full border border-neutral-200 bg-[#FAF8F3] p-3 font-mono text-xs normal-case outline-none"
            placeholder='{"statement":{"version":"ea-guard-marketing-review/v1",...},"signature":"base64"}'
            autoComplete="off"
            spellCheck={false}
          />
          <span className="mt-1 block font-normal normal-case">The private signing key must remain with the registered reviewer. The server verifies signer identity and exact candidate/deployment pins.</span>
        </label>
      ) : null}
      <textarea
        value={comments}
        onChange={(event) => setComments(event.target.value)}
        className="h-24 w-full border border-neutral-200 bg-[#FAF8F3] px-3 py-2 text-sm outline-none"
        placeholder="Reviewer comments"
      />
      <div className="flex flex-wrap gap-2">
        {DECISIONS.map((decision) => (
          <button
            key={decision.id}
            type="button"
            onClick={() => submit(decision.id)}
            disabled={Boolean(pending)}
            className="bg-[#1B2B4D] px-4 py-2 text-xs font-black uppercase tracking-wider text-white disabled:opacity-50"
          >
            {pending === decision.id ? 'Saving...' : decision.label}
          </button>
        ))}
      </div>
      {message ? <p className="text-xs font-semibold text-neutral-600">{message}</p> : null}
    </div>
  );
}
