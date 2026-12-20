'use client';

import { useEffect, useMemo, useState } from 'react';
import { MARKETING_REVIEW_CHECKS, canonicalMarketingReviewJson, signBrowserMarketingReview } from '@/lib/marketing-review-browser-crypto.mjs';

type CheckResult = 'pass' | 'needs-correction' | 'not-verified';
type ReviewDecision = 'approved' | 'rejected' | 'revision-requested';
type Assignment = {
  assignment_id: string; launch_id: string; reviewer_email: string; key_id: string; prepared_by: string;
  candidate_json: { repository: string; branch: string; commitSha: string; deploymentId: string; deploymentUrl: string };
  evidence_json: { reviewPackage?: string; deployment?: string }; status: string; expires_at: string;
  decision_json?: { statement?: { decision?: ReviewDecision; reviewedAt?: string; review?: { summary?: string; checks?: Array<{ id: string; result: CheckResult; note: string }> } }; signature?: string } | null;
  decision_statement_sha256?: string | null; decision_signature_sha256?: string | null; verified_at?: string | null;
};
const INCOMPLETE: Record<string, CheckResult> = Object.fromEntries(MARKETING_REVIEW_CHECKS.map(item => [item.id, 'not-verified']));

export default function MarketingReviewerPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selected, setSelected] = useState<Assignment | null>(null);
  const [decision, setDecision] = useState<ReviewDecision>('approved');
  const [checks, setChecks] = useState<Record<string, CheckResult>>({ ...INCOMPLETE });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState('');
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [offlineEnvelopeFile, setOfflineEnvelopeFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [message, setMessage] = useState('Loading your assigned review…');
  const [busy, setBusy] = useState(false);
  const allPass = useMemo(() => MARKETING_REVIEW_CHECKS.every(check => checks[check.id] === 'pass'), [checks]);
  const hasIssue = useMemo(() => MARKETING_REVIEW_CHECKS.some(check => checks[check.id] !== 'pass'), [checks]);
  const reviewStatement = useMemo(() => selected ? ({
    version: 'ea-guard-marketing-review/v2', reviewerId: selected.reviewer_email, keyId: selected.key_id,
    launchId: selected.launch_id, decision, reviewedAt: new Date().toISOString(), candidate: selected.candidate_json,
    review: { checks: MARKETING_REVIEW_CHECKS.map(item => ({ id: item.id, result: checks[item.id], note: (notes[item.id] ?? '').trim() })), summary: summary.trim() },
  }) : null, [selected, decision, checks, notes, summary]);

  useEffect(() => {
    let active = true;
    fetch('/api/ea-guard/marketing/reviewer/assignments', { cache: 'no-store' })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Reviewer access is unavailable.');
        if (!active) return;
        setAssignments(result.assignments ?? []);
        setMessage(result.assignments?.length ? '' : 'No candidate is currently assigned to you.');
      })
      .catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);
  function beginReview(item: Assignment) {
    setSelected(item); setDecision('approved'); setChecks({ ...INCOMPLETE }); setNotes({}); setSummary(''); setKeyFile(null); setOfflineEnvelopeFile(null); setPassphrase(''); setAcknowledged(false); setMessage('');
  }
  async function signAndSubmit() {
    if (!selected || !keyFile || !passphrase || !reviewStatement || !acknowledged) return;
    if (decision === 'approved' && !allPass) { setMessage('Approval requires every checklist item to pass.'); return; }
    if (decision !== 'approved' && !hasIssue) { setMessage('Mark at least one item as needing correction or not verified.'); return; }
    setBusy(true); setMessage('');
    try {
      if (keyFile.size > 8192) throw new Error('The encrypted key file is unexpectedly large. Select the file created by the reviewer key page.');
      const envelope = await signBrowserMarketingReview(await keyFile.text(), passphrase, reviewStatement);
      setPassphrase('');
      await submitEnvelope(envelope, selected, decision);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not submit the signed review.'); }
    finally { setBusy(false); }
  }
  async function submitOfflineEnvelope() {
    if (!selected || !offlineEnvelopeFile || !reviewStatement || !acknowledged) return;
    if (offlineEnvelopeFile.size > 16384) { setMessage('The signed decision file is unexpectedly large.'); return; }
    if (decision === 'approved' && !allPass) { setMessage('Approval requires every checklist item to pass.'); return; }
    if (decision !== 'approved' && !hasIssue) { setMessage('Mark at least one item as needing correction or not verified.'); return; }
    setBusy(true); setMessage('');
    try {
      const envelope = JSON.parse(await offlineEnvelopeFile.text());
      if (!envelope?.statement || typeof envelope.signature !== 'string' ||
          canonicalMarketingReviewJson(envelope.statement) !== canonicalMarketingReviewJson(reviewStatement)) {
        throw new Error('This signed file does not match the exact open review statement. Keep the assignment page open and export/sign its current statement again.');
      }
      await submitEnvelope(envelope, selected, decision);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not submit the offline signed review.'); }
    finally { setBusy(false); }
  }
  async function submitEnvelope(envelope: unknown, assignment: Assignment, selectedDecision: ReviewDecision) {
    const response = await fetch(`/api/ea-guard/marketing/reviewer/assignments/${assignment.assignment_id}/decision`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ attestation: envelope }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Signed review was rejected.');
    setSelected(null); setKeyFile(null); setOfflineEnvelopeFile(null); setMessage('Decision accepted. Reloading EACP to confirm its signed receipt…');
    const readbackResponse = await fetch('/api/ea-guard/marketing/reviewer/assignments', { cache: 'no-store' });
    const readback = await readbackResponse.json() as { assignments?: Assignment[] };
    if (!readbackResponse.ok) throw new Error('The decision may have been accepted, but EACP readback failed. Do not resubmit; ask the owner to inspect this assignment.');
    setAssignments(readback.assignments ?? []);
    const stored = readback.assignments?.find(item => item.assignment_id === assignment.assignment_id && item.status === 'decided' && item.decision_json?.statement?.decision === selectedDecision);
    if (!stored?.verified_at || !stored.decision_statement_sha256 || !stored.decision_signature_sha256) throw new Error('The decision may have been accepted, but its signed EACP readback could not be confirmed. Do not resubmit; ask the owner to inspect this assignment.');
    setMessage(`EACP readback verified: ${decisionLabel(selectedDecision)} is stored for this candidate. Statement digest ${stored.decision_statement_sha256.slice(0, 16)}…`);
  }

  return <main className="mx-auto min-h-screen max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
    <header className="mb-6 rounded-2xl bg-slate-950 p-5 text-white sm:p-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-200">EA Guard · Independent reviewer</p><h1 className="mt-2 text-2xl font-semibold">Welcome to your marketing review</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">Review the exact protected Preview and evidence assigned to you. Complete the checklist, then approve, reject, or request corrections. Your choice and checklist are signed in your browser, verified by EA Guard, and stored in EACP.</p><ol className="mt-4 grid gap-2 text-sm text-slate-200 sm:grid-cols-3"><li>1. Open the pinned Preview and evidence.</li><li>2. Inspect the site and record each check.</li><li>3. Sign locally, submit once, verify the receipt.</li></ol><a className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-indigo-300 px-4 text-sm font-semibold" href="/review/marketing/prepare">Create or prepare your encrypted reviewer key</a></header>
    <p role="status" aria-live="polite" className="mb-4 min-h-6 text-sm text-slate-700">{message}</p>
    <div className="grid gap-4">{assignments.map(item => <article key={item.assignment_id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Assigned candidate</p><h2 className="mt-1 text-lg font-semibold">{item.candidate_json.repository}</h2></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{item.status}</span></div><dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-slate-500">Branch</dt><dd className="break-all font-mono">{item.candidate_json.branch}</dd></div><div><dt className="text-slate-500">Commit</dt><dd className="break-all font-mono">{item.candidate_json.commitSha}</dd></div><div><dt className="text-slate-500">Preview deployment</dt><dd className="break-all font-mono">{item.candidate_json.deploymentId}</dd></div><div><dt className="text-slate-500">Invitation expires</dt><dd>{new Date(item.expires_at).toLocaleString()}</dd></div></dl><div className="mt-4 flex flex-wrap gap-3"><a className="inline-flex min-h-11 items-center rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white" href={item.candidate_json.deploymentUrl} target="_blank" rel="noreferrer">Open certified website Preview</a>{item.evidence_json.reviewPackage && <a className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium" href={item.evidence_json.reviewPackage} target="_blank" rel="noreferrer">Open review evidence</a>}{item.status === 'enrolled' && <button onClick={() => beginReview(item)} className="min-h-11 rounded-lg border border-indigo-300 px-4 py-2.5 text-sm font-semibold text-indigo-800">Start interactive review</button>}</div>{item.status === 'decided' && item.decision_json?.statement && <section className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4"><h3 className="font-semibold text-emerald-950">Verified EACP readback</h3><p className="mt-1 text-sm">Decision: {decisionLabel(item.decision_json.statement.decision ?? 'rejected')} · Verified: {item.verified_at ? new Date(item.verified_at).toLocaleString() : '—'}</p><p className="mt-2 break-all font-mono text-xs text-emerald-950">Statement SHA-256: {item.decision_statement_sha256}</p><p className="mt-1 break-all font-mono text-xs text-emerald-950">Signature SHA-256: {item.decision_signature_sha256}</p><p className="mt-2 text-sm leading-5">{item.decision_json.statement.review?.summary}</p></section>}</article>)}</div>
      {selected && <section className="mt-6 rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm sm:p-6"><h2 className="text-xl font-semibold text-slate-950">Interactive website quality and usability checklist</h2><p className="mt-2 text-sm leading-6 text-slate-600">Inspect the linked Preview at desktop and mobile widths. Choose Pass, Needs correction, or Not verified for every item. Notes and your selected decision are included in your signature.</p><div className="mt-5 space-y-3">{MARKETING_REVIEW_CHECKS.map(item => <fieldset key={item.id} className="rounded-xl border border-slate-200 p-4"><legend className="px-1 text-sm font-semibold text-slate-900">{item.label}</legend><div className="mt-2 grid grid-cols-3 gap-2">{(['pass', 'needs-correction', 'not-verified'] as CheckResult[]).map(value => <label key={value} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-2 text-center text-xs font-semibold sm:text-sm ${checks[item.id] === value ? 'border-indigo-700 bg-indigo-50 text-indigo-900' : 'border-slate-200 text-slate-700'}`}><input className="sr-only" type="radio" name={`check-${item.id}`} checked={checks[item.id] === value} onChange={() => setChecks(current => ({ ...current, [item.id]: value }))} />{value === 'pass' ? 'Pass' : value === 'needs-correction' ? 'Needs correction' : 'Not verified'}</label>)}</div><label className="mt-3 block text-xs font-medium text-slate-700" htmlFor={`note-${item.id}`}>Finding or evidence note (optional)</label><textarea id={`note-${item.id}`} maxLength={500} rows={2} value={notes[item.id] ?? ''} onChange={event => setNotes(current => ({ ...current, [item.id]: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm" /></fieldset>)}</div><label className="mt-5 block text-sm font-semibold" htmlFor="review-summary">Review summary</label><textarea id="review-summary" maxLength={2000} rows={4} value={summary} onChange={event => setSummary(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm" placeholder="Summarize the evidence behind your decision." /><fieldset className="mt-5"><legend className="text-sm font-semibold">Your independent decision</legend><div className="mt-2 grid gap-2 sm:grid-cols-3">{([['approved', 'Approve'], ['rejected', 'Reject'], ['revision-requested', 'Request corrections']] as const).map(([value, label]) => <label key={value} className={`flex min-h-12 cursor-pointer items-center justify-center rounded-lg border px-4 text-sm font-semibold ${decision === value ? 'border-indigo-700 bg-indigo-50 text-indigo-900' : 'border-slate-300'}`}><input className="sr-only" type="radio" name="review-decision" checked={decision === value} onChange={() => setDecision(value)} />{label}</label>)}</div></fieldset><div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4"><h3 className="text-sm font-semibold">Sign securely in this browser</h3><p className="mt-1 text-xs leading-5 text-slate-600">Choose the encrypted private-key file you created and enter its passphrase. The file and passphrase are processed locally; only the signed decision is sent to EACP.</p><label className="mt-3 block text-sm font-medium" htmlFor="review-key-file">Encrypted reviewer key file</label><input id="review-key-file" type="file" accept="application/json,.json" onChange={event => setKeyFile(event.target.files?.[0] ?? null)} className="mt-2 block min-h-11 w-full text-sm" /><label className="mt-3 block text-sm font-medium" htmlFor="review-sign-passphrase">Private-key passphrase</label><input id="review-sign-passphrase" type="password" autoComplete="current-password" value={passphrase} onChange={event => setPassphrase(event.target.value)} className="mt-2 min-h-12 w-full rounded-lg border border-slate-300 px-3 text-base" /></div><label className="mt-4 flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 text-sm leading-5"><input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />I reviewed this exact candidate and checklist. This is my own independent decision, and signing does not deploy or authorize production.</label><details className="mt-5 rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer text-sm font-semibold">Review exact signed statement</summary><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-xs">{JSON.stringify(reviewStatement, null, 2)}</pre><button type="button" onClick={() => downloadJson(reviewStatement, 'ea-guard-marketing-review-statement.v2.json')} className="mt-3 min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold">Download unsigned statement for offline signing</button></details><details className="mt-4 rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer text-sm font-semibold">Submit a signed envelope from the offline HTML utility</summary><p className="mt-2 text-sm leading-6 text-slate-600">Keep this assignment page open while you sign its downloaded statement offline. Select the returned signed envelope here. The envelope must match this exact checklist and candidate before EACP submission.</p><label className="mt-3 block text-sm font-medium" htmlFor="offline-signed-envelope">Signed decision envelope</label><input id="offline-signed-envelope" type="file" accept="application/json,.json" onChange={event => setOfflineEnvelopeFile(event.target.files?.[0] ?? null)} className="mt-2 block min-h-11 w-full text-sm" /><button type="button" disabled={busy || !offlineEnvelopeFile || !acknowledged || (decision === 'approved' && !allPass) || (decision !== 'approved' && !hasIssue)} onClick={submitOfflineEnvelope} className="mt-3 min-h-12 w-full rounded-lg bg-indigo-700 px-4 font-semibold text-white disabled:opacity-50">Verify and submit offline signed decision</button></details><div className="mt-5 flex flex-col gap-3 sm:flex-row"><button disabled={busy || !keyFile || !passphrase || !acknowledged || (decision === 'approved' && !allPass) || (decision !== 'approved' && !hasIssue)} onClick={signAndSubmit} className="min-h-12 flex-1 rounded-lg bg-indigo-700 px-4 font-semibold text-white disabled:opacity-50">{busy ? 'Signing and verifying…' : 'Sign and submit decision'}</button><button disabled={busy} onClick={() => setSelected(null)} className="min-h-12 rounded-lg border border-slate-300 px-4 font-semibold">Cancel review</button></div></section>}
  </main>;
}

function decisionLabel(decision: ReviewDecision) { return decision === 'approved' ? 'Approved' : decision === 'rejected' ? 'Rejected' : 'Corrections requested'; }
function downloadJson(value: unknown, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
