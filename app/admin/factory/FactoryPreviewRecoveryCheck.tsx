'use client';

import { useState } from 'react';

const projectsPath = '/api/admin/factory/synthetic-projects';

async function expectProject(path: string, body: object, projectId: string, status: 'ACTIVE' | 'PAUSED') {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || `Request failed (${response.status}).`);
  if (result?.project?.projectId !== projectId || result.project.status !== status) {
    throw new Error(`Expected project ${projectId} to be ${status.toLowerCase()}.`);
  }
  return Number(result.project.revision);
}

export default function FactoryPreviewRecoveryCheck() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  async function run() {
    setBusy(true);
    const projectId = `proj-syn-${crypto.randomUUID()}`;
    const lifecycle = `${projectsPath}/${projectId}/lifecycle`;
    let stage = 'Create';
    try {
      setResult(`Creating ${projectId}…`);
      const created = await expectProject(projectsPath, { projectId }, projectId, 'ACTIVE');
      stage = 'Pause';
      const paused = await expectProject(lifecycle, { action: 'pause' }, projectId, 'PAUSED');
      stage = 'Resume';
      const resumed = await expectProject(lifecycle, { action: 'resume' }, projectId, 'ACTIVE');
      if (!Number.isSafeInteger(created) || paused !== created + 1 || resumed !== paused + 1) {
        throw new Error('The saved project revisions did not advance exactly once per stage.');
      }
      setResult(`Passed. Project ${projectId} was created, paused and resumed across separate requests.`);
    } catch (error) {
      setResult(`${stage} failed for ${projectId}. ${error instanceof Error ? error.message : 'Unexpected error.'}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border border-neutral-200 bg-white p-5">
      <h2 className="text-lg font-semibold">Factory Preview recovery</h2>
      <button type="button" onClick={() => void run()} disabled={busy} className="mt-3 rounded bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50">
        Run synthetic recovery check
      </button>
      {result && <p role="status" className="mt-3 break-words text-sm">{result}</p>}
    </section>
  );
}
