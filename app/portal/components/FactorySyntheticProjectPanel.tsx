'use client';

import { useEffect, useState } from 'react';

type ModuleId = 'dashboard' | 'amplifi' | 'update-hub';
type ProjectSnapshot = {
  projectId: string;
  status: 'ACTIVE' | 'PAUSED';
  revision: number;
  state: { modules?: Partial<Record<ModuleId, Record<string, unknown>>> };
};

export default function FactorySyntheticProjectPanel({
  slug,
  moduleId,
  projectId,
  storageMode,
}: {
  slug: string;
  moduleId: ModuleId;
  projectId: string;
  storageMode: 'development' | 'preview';
}) {
  const [project, setProject] = useState<ProjectSnapshot | null>(null);
  const [message, setMessage] = useState('Loading synthetic project…');
  const [signInNeeded, setSignInNeeded] = useState(false);
  const [busy, setBusy] = useState(false);
  const endpoint = `/api/portal/${encodeURIComponent(slug)}/factory-projects/${encodeURIComponent(projectId)}/${moduleId}`;
  const previewQuery = `?factoryProjectId=${encodeURIComponent(projectId)}`;

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (response.status === 401 || response.status === 403) setSignInNeeded(true);
        if (!response.ok) throw new Error(payload.error || `Project read failed (${response.status}).`);
        return payload.project as ProjectSnapshot;
      })
      .then((snapshot) => {
        if (controller.signal.aborted) return;
        setProject(snapshot);
        setMessage('Shared synthetic project connected.');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setProject(null);
        setMessage(error instanceof Error ? error.message : 'Project is unavailable.');
      });
    return () => controller.abort();
  }, [endpoint]);

  async function saveCheckpoint() {
    setBusy(true);
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patch: { lastCheckpoint: new Date().toISOString() } }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || `Project update failed (${response.status}).`);
      setProject(payload.project);
      setMessage(`${moduleId} checkpoint saved to the shared project.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Project update failed.');
    } finally { setBusy(false); }
  }

  return (
    <section aria-label="Synthetic Factory project" data-factory-project-id={projectId}
      style={{ border: '1px solid #c8d3d3', borderRadius: 12, padding: 16, marginBlock: 16, background: '#f7faf9' }}>
      <p style={{ margin: 0, fontSize: 12, letterSpacing: '.08em', textTransform: 'uppercase' }}>{storageMode === 'preview' ? 'Protected Preview' : 'Local development'} · Synthetic project</p>
      <h2 style={{ margin: '6px 0', fontSize: 18 }}>{project?.projectId ?? projectId}</h2>
      <p role="status" aria-live="polite" style={{ margin: '4px 0 12px' }}>{message}</p>
      {signInNeeded && <a href={`/portal/login?next=${encodeURIComponent(`/portal/${slug}${previewQuery}`)}`}>Sign in to this project</a>}
      {project ? <>
        <p style={{ margin: '4px 0' }}>Status: <strong>{project.status}</strong> · revision {project.revision}</p>
        <p style={{ margin: '4px 0' }}>This project state is shared by Dashboard, Amplifi, and Update Hub.</p>
        <button type="button" onClick={() => void saveCheckpoint()} disabled={busy || project.status !== 'ACTIVE'}>
          {busy ? 'Saving…' : `Save ${moduleId} checkpoint`}
        </button>
        <nav aria-label="Synthetic project modules" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
          <a href={`/portal/${encodeURIComponent(slug)}${previewQuery}`}>Dashboard</a>
          <a href={`/portal/${encodeURIComponent(slug)}/amplifi${previewQuery}`}>Amplifi</a>
          <a href={`/portal/${encodeURIComponent(slug)}/updates${previewQuery}`}>Update Hub</a>
        </nav>
      </> : null}
    </section>
  );
}
