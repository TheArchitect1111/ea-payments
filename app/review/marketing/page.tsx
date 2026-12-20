'use client';

import { useEffect, useState } from 'react';

type Assignment = {
  assignment_id: string; launch_id: string; reviewer_email: string; key_id: string;
  prepared_by: string; candidate_json: { repository: string; branch: string; commitSha: string; deploymentId: string; deploymentUrl: string };
  evidence_json: { reviewPackage?: string; deployment?: string }; status: string; expires_at: string;
};

export default function MarketingReviewerPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selected, setSelected] = useState<Assignment | null>(null);
  const [signedEnvelope, setSignedEnvelope] = useState('');
  const [message, setMessage] = useState('Loading assigned reviews…');
  const [busy, setBusy] = useState(false);
  async function refresh() {
    const response = await fetch('/api/ea-guard/marketing/reviewer/assignments', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Reviewer access is unavailable.');
    setAssignments(result.assignments ?? []);
    setMessage(result.assignments?.length ? '' : 'No candidate is currently assigned to you.');
  }
  useEffect(() => {
    let active = true;
    fetch('/api/ea-guard/marketing/reviewer/assignments', { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Reviewer access is unavailable.');
        if (!active) return;
        setAssignments(result.assignments ?? []);
        setMessage(result.assignments?.length ? '' : 'No candidate is currently assigned to you.');
      })
      .catch((error) => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);
  function statementFor(item: Assignment) {
    return {
      version: 'ea-guard-marketing-review/v1',
      reviewerId: item.reviewer_email,
      keyId: item.key_id,
      launchId: item.launch_id,
      decision: 'approved',
      reviewedAt: new Date().toISOString(),
      candidate: item.candidate_json,
    };
  }
  function downloadStatement(item: Assignment) {
    const blob = new Blob([`${JSON.stringify(statementFor(item), null, 2)}\n`], { type: 'application/json' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `ea-guard-review-${item.assignment_id}.json`; link.click(); URL.revokeObjectURL(link.href);
  }
  async function submit() {
    if (!selected) return;
    setBusy(true); setMessage('');
    try {
      const attestation = JSON.parse(signedEnvelope);
      const response = await fetch(`/api/ea-guard/marketing/reviewer/assignments/${selected.assignment_id}/decision`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ attestation }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Signed decision rejected.');
      setMessage('Signed decision verified and recorded for this candidate.'); setSelected(null); setSignedEnvelope(''); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Signed decision rejected.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto min-h-screen max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
    <header className="mb-6"><p className="text-sm font-semibold uppercase tracking-wide text-indigo-700">EA Guard · Reviewer workspace</p><h1 className="mt-1 text-2xl font-semibold text-slate-950">Assigned marketing candidate</h1><p className="mt-2 text-sm text-slate-600">Only assignments bound to your reviewer identity are shown. Decisions are checked against the pinned commit and protected Preview deployment.</p></header>
    <p role="status" aria-live="polite" className="mb-4 text-sm text-slate-700">{message}</p>
    <div className="grid gap-4">{assignments.map((item) => <article key={item.assignment_id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">{item.candidate_json.repository}</h2><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium">{item.status}</span></div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-slate-500">Branch</dt><dd className="break-all font-mono">{item.candidate_json.branch}</dd></div><div><dt className="text-slate-500">Commit</dt><dd className="break-all font-mono">{item.candidate_json.commitSha}</dd></div><div><dt className="text-slate-500">Preview deployment</dt><dd><a className="break-all text-indigo-700 underline" href={item.candidate_json.deploymentUrl} target="_blank" rel="noreferrer">{item.candidate_json.deploymentUrl}</a></dd></div><div><dt className="text-slate-500">Expires</dt><dd>{new Date(item.expires_at).toLocaleString()}</dd></div></dl>
      <div className="mt-4 flex flex-wrap gap-3">{item.evidence_json.reviewPackage && <a className="min-h-11 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium" href={item.evidence_json.reviewPackage} target="_blank" rel="noreferrer">Open review evidence</a>}{item.status === 'enrolled' && <button onClick={() => { setSelected(item); downloadStatement(item); }} className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white">Prepare signed review</button>}</div>
    </article>)}</div>
    {selected && <section className="mt-6 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 sm:p-6"><h2 className="text-lg font-semibold">Submit independently signed decision</h2><p className="mt-2 text-sm leading-6 text-slate-700">The downloaded JSON contains the exact candidate statement. Sign it using your independently controlled Ed25519 private key, then paste the signer’s complete attestation JSON below. The private key remains on your device.</p><label htmlFor="signed-envelope" className="mt-4 block text-sm font-medium">Signed attestation JSON</label><textarea id="signed-envelope" value={signedEnvelope} onChange={(event) => setSignedEnvelope(event.target.value)} rows={8} className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs" placeholder="Paste the complete signed attestation" /><div className="mt-3 flex flex-wrap gap-3"><button disabled={busy || !signedEnvelope.trim()} onClick={submit} className="min-h-11 rounded-lg bg-indigo-700 px-4 font-semibold text-white disabled:opacity-50">{busy ? 'Verifying…' : 'Verify and submit approval'}</button><button onClick={() => setSelected(null)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 font-medium">Cancel</button></div></section>}
  </main>;
}
