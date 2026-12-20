'use client';

import ReviewFiles from './ReviewFiles';
import { NAVY, GOLD } from '@/lib/design-system';
import Link from 'next/link';
import { useState } from 'react';
import type { EACPLaunchRecord } from '@/lib/eacp-launch';

const DEFAULT_COMMAND = 'EACP Client: Bob Rumball Centre Goal: Training Transformation Deliverable: Website + Portal + Learning Hub Notes: Convert videos, SOPs, policies, and PowerPoints into modular learning.';
const DEFAULT_PREVIEW_COMMAND = 'EACP Client: Alpha Certification Studio Goal: Help fictional community members find trusted programs and take a clear next step Deliverable: Website and client portal Industry: Community services Notes: Fictional acceptance project. Tell a concise story about who the organization helps, why it exists, what changes for members, and how the portal supports follow-through.';

type PreviewProjectState = {
  projectId: string;
  portalSlug: string;
  siteUrl?: string;
  portalUrl?: string;
  portalLoginUrl?: string;
};

const CERTIFIED_MARKETING_CANDIDATE = {
  repository: 'TheArchitect1111/ea-payments',
  branch: 'ea/guard-marketing-qr-fix-20261219',
  commitSha: 'faaeef41751c2f83728a40cdb4f9628cfda03747',
  deploymentId: 'dpl_26TQqyCvMT1TdgaMeAHphDLb9184',
  deploymentUrl: 'https://ea-payments-7ylul0z90-the-architects-projects-cc813778.vercel.app',
};

export default function LaunchesClient({
  initialLaunches,
  previewMode = false,
}: {
  initialLaunches: EACPLaunchRecord[];
  previewMode?: boolean;
}) {
  const [launches, setLaunches] = useState(initialLaunches);
  const [command, setCommand] = useState(previewMode ? DEFAULT_PREVIEW_COMMAND : DEFAULT_COMMAND);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [previewProjects, setPreviewProjects] = useState<Record<string, PreviewProjectState>>({});
  const [previewPending, setPreviewPending] = useState<string | null>(null);
  const [previewMessages, setPreviewMessages] = useState<Record<string, string>>({});
  const [candidateBinding, setCandidateBinding] = useState(CERTIFIED_MARKETING_CANDIDATE);
  const [candidatePending, setCandidatePending] = useState(false);

  async function refreshLaunches() {
    setError('');
    try {
      const response = await fetch('/api/ea-factory/launch', { credentials: 'include' });
      const payload = await response.json();
      if (!response.ok || !Array.isArray(payload.launches)) {
        setError(payload.error ?? 'Could not refresh EACP launches.');
        return;
      }
      setLaunches(payload.launches as EACPLaunchRecord[]);
    } catch {
      setError('Could not refresh EACP launches.');
    }
  }

  async function launchEACP(commandToCreate = command, releaseBinding?: typeof candidateBinding) {
    setPending(true);
    setError('');

    try {
      const response = await fetch('/api/ea-factory/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: commandToCreate, ...(releaseBinding ? { releaseBinding } : {}) }),
      });
      const payload = await response.json();

      if (!response.ok) {
        setError(payload.correction ?? payload.error ?? 'Launch failed.');
        return;
      }

      const launch = payload.launch as EACPLaunchRecord;
      setLaunches((current) => [launch, ...current.filter((item) => item.id !== launch.id)]);
      window.dispatchEvent(new CustomEvent('ea-guide:launch-ready'));
    } catch {
      setError('Launch failed. Check the EACP command and try again.');
    } finally {
      setPending(false);
    }
  }

  async function createPreviewProject(launch: EACPLaunchRecord) {
    setPreviewPending(launch.id);
    setPreviewMessages((current) => ({ ...current, [launch.id]: '' }));
    try {
      const response = await fetch(`/api/ea-factory/launch/${encodeURIComponent(launch.id)}/preview-project`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok || !payload.project) {
        setPreviewMessages((current) => ({
          ...current,
          [launch.id]: payload.error ?? 'Could not create the tenant-scoped Preview project.',
        }));
        return;
      }
      setPreviewProjects((current) => ({
        ...current,
        [launch.id]: {
          projectId: payload.project.projectId,
          portalSlug: payload.project.portalSlug,
        },
      }));
      setPreviewMessages((current) => ({ ...current, [launch.id]: 'Preview project is ready for website review.' }));
    } catch {
      setPreviewMessages((current) => ({ ...current, [launch.id]: 'Could not create the Preview project.' }));
    } finally {
      setPreviewPending(null);
    }
  }

  async function publishPreviewWebsite(launch: EACPLaunchRecord) {
    const project = previewProjects[launch.id];
    if (!project) return;
    setPreviewPending(launch.id);
    setPreviewMessages((current) => ({ ...current, [launch.id]: '' }));
    try {
      const response = await fetch('/api/admin/factory/publish-website', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project.projectId }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        const gate = payload.directorGate?.error || payload.error;
        setPreviewMessages((current) => ({
          ...current,
          [launch.id]: gate ?? 'The Experience Director publish gate blocked this website.',
        }));
        return;
      }
      setPreviewProjects((current) => ({
        ...current,
        [launch.id]: {
          ...project,
          siteUrl: payload.siteUrl,
          portalUrl: payload.portalUrl,
          portalLoginUrl: payload.portalLoginUrl,
        },
      }));
      setPreviewMessages((current) => ({
        ...current,
        [launch.id]: payload.siteUrl ? 'Website published through the Experience Director gate.' : 'Website publish completed.',
      }));
    } catch {
      setPreviewMessages((current) => ({ ...current, [launch.id]: 'Could not publish the Preview website.' }));
    } finally {
      setPreviewPending(null);
    }
  }

  return (
    <div className="space-y-8">
      <section className="border border-neutral-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.28em]" style={{ color: GOLD }}>
              EACP Command
            </p>
            <h2 className="mt-2 text-2xl font-black tracking-tight" style={{ color: NAVY }}>
              Launch Engine
            </h2>
          </div>
          <button
            type="button"
            onClick={() => launchEACP()}
            disabled={pending}
            className="bg-[#C9A844] px-5 py-3 text-xs font-black uppercase tracking-wider text-[#1B2B4D] disabled:opacity-50"
          >
            {pending ? 'Launching...' : 'Launch Workflow'}
          </button>
        </div>
        {previewMode ? (
          <p className="mt-3 text-xs leading-5 text-neutral-500">
            Preview projects stay tenant-scoped. EACP approval is required before project creation, and the Experience Director gate must approve the website before publishing.
          </p>
        ) : null}
        <textarea
          value={command}
          onChange={(event) => setCommand(event.target.value)}
          className="mt-5 h-48 w-full border border-neutral-200 bg-[#FAF8F3] p-4 text-sm leading-6 outline-none"
          aria-label="EACP launch command"
        />
        {error ? <p className="mt-3 text-sm font-semibold text-red-700">{error}</p> : null}
      </section>

      <section className="border border-neutral-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.28em] text-[#C9A844]">EA Guard / Marketing candidate</p>
        <h2 className="mt-2 text-xl font-black text-[#1B2B4D]">Create a candidate-bound pending EACP record</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-neutral-600">This creates a durable review-pending record only. It does not approve, publish, deploy, or enable checkout. The creator account is captured from your authenticated session. Independent approval requires a reviewer signature for these exact pins.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {Object.entries(candidateBinding).map(([key, value]) => (
            <label key={key} className="block text-xs font-bold uppercase tracking-wide text-neutral-500">
              {key}
              <input
                value={value}
                onChange={event => setCandidateBinding(current => ({ ...current, [key]: event.target.value }))}
                className="mt-1 w-full border border-neutral-300 px-3 py-2 font-mono text-xs text-neutral-800"
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          onClick={async () => {
            setCandidatePending(true);
            try {
              await launchEACP('EACP Client: Efficiency Architects Goal: Launch the certified public marketing website Deliverable: Public marketing website Notes: Candidate-bound independent EA Guard review. Checkout and live payments remain disabled.', candidateBinding);
            } finally {
              setCandidatePending(false);
            }
          }}
          disabled={pending || candidatePending}
          className="mt-4 bg-[#1B2B4D] px-4 py-3 text-xs font-black uppercase tracking-wider text-white disabled:opacity-50"
        >
          {candidatePending ? 'Creating pending record...' : 'Create pending review record'}
        </button>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.28em]" style={{ color: GOLD }}>
              Launch Records
            </p>
            <h2 className="mt-2 text-2xl font-black tracking-tight" style={{ color: NAVY }}>
              Approval Queue
            </h2>
          </div>
          <div className="flex items-center gap-4">
            {previewMode ? (
              <button type="button" onClick={refreshLaunches} className="text-sm font-bold" style={{ color: NAVY }}>
                Refresh status
              </button>
            ) : null}
            <Link href="/admin/ea-factory/approvals" className="text-sm font-bold" style={{ color: NAVY }}>
              Continue To Approval
            </Link>
          </div>
        </div>

        {launches.length === 0 ? (
          <div className="border border-dashed border-neutral-300 bg-white p-8 text-sm text-neutral-500">
            No EACP launches have been created in this runtime session.
          </div>
        ) : (
          <div className="overflow-hidden border border-neutral-200 bg-white shadow-sm">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-[#FAF8F3] text-xs uppercase tracking-wider text-neutral-500">
                <tr>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Brief Links</th>
                  <th className="px-4 py-3">Repo Recommendations</th>
                  {previewMode ? <th className="px-4 py-3">Preview delivery</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {launches.map((launch) => (
                  <tr key={launch.id}>
                    <td className="px-4 py-4 align-top">
                      <Link href={launch.links.reviewPackage} className="font-black hover:underline" style={{ color: NAVY }}>
                        {launch.client}
                      </Link>
                      <p className="mt-1 text-xs text-neutral-500">{launch.goal}</p>
                      {launch.releaseBinding ? <p className="mt-2 max-w-72 break-all font-mono text-[10px] text-neutral-500">Candidate {launch.releaseBinding.commitSha} · deployment {launch.releaseBinding.deploymentId} · independent review {launch.independentReview ? 'verified' : 'pending'}</p> : null}
                    </td>
                    <td className="px-4 py-4 align-top">
                      <span className="rounded-full bg-[#FAF8F3] px-3 py-1 text-xs font-bold uppercase tracking-wider text-neutral-600">
                        {launch.status.replaceAll('-', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-4 align-top text-neutral-600">{new Date(launch.timestamp).toLocaleString()}</td>
                    <td className="px-4 py-4 align-top">
                      <div className="flex flex-wrap gap-2">
                        <Link href={launch.links.reviewPackage} className="text-xs font-bold" style={{ color: NAVY }}>Review Package</Link>
                        <Link href={launch.links.projectBrief} className="text-xs font-bold" style={{ color: NAVY }}>Project Brief</Link>
                        <Link href={launch.links.skinBrief} className="text-xs font-bold" style={{ color: NAVY }}>Skin Brief</Link>
                      </div>
                    </td>
                    <td className="px-4 py-4 align-top">
                      <div className="space-y-1">
                        {launch.recommendedRepos.slice(0, 3).map((repo) => (
                          <p key={repo.id} className="text-xs text-neutral-600">
                            <strong>{repo.compatibilityScore}</strong> {repo.name}
                          </p>
                        ))}
                      </div>
                    </td>
                    {previewMode ? (
                      <td className="px-4 py-4 align-top">
                        {launch.status === 'approved' ? (
                          <div className="space-y-3">
                            <button
                              type="button"
                              onClick={() => createPreviewProject(launch)}
                              disabled={previewPending === launch.id}
                              className="rounded bg-[#1B2B4D] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                            >
                              {previewPending === launch.id ? 'Preparing...' : 'Create / open project'}
                            </button>
                            {previewProjects[launch.id] ? (
                              <>
                                <p className="font-mono text-[11px] text-neutral-500">
                                  {previewProjects[launch.id].projectId}
                                </p>
                                {launch.storefrontOrderId?<ReviewFiles id={previewProjects[launch.id].projectId}/>:(<button
                                  type="button"
                                  onClick={() => publishPreviewWebsite(launch)}
                                  disabled={previewPending === launch.id}
                                  className="rounded bg-[#C9A844] px-3 py-2 text-xs font-bold text-[#1B2B4D] disabled:opacity-50"
                                >
                                  Publish through Director gate
                                </button>)}
                                {previewProjects[launch.id].siteUrl ? (
                                  <div className="flex flex-col gap-1 text-xs font-bold">
                                    <a href={previewProjects[launch.id].siteUrl} target="_blank" rel="noreferrer" className="underline">
                                      View website
                                    </a>
                                    {previewProjects[launch.id].portalLoginUrl ? (
                                      <a href={previewProjects[launch.id].portalLoginUrl} target="_blank" rel="noreferrer" className="underline">
                                        Client portal sign-in
                                      </a>
                                    ) : null}
                                    {previewProjects[launch.id].portalUrl ? (
                                      <a href={previewProjects[launch.id].portalUrl} target="_blank" rel="noreferrer" className="underline">
                                        Delivery portal
                                      </a>
                                    ) : null}
                                  </div>
                                ) : null}
                              </>
                            ) : null}
                          </div>
                        ) : (
                          <Link href={launch.links.approval} className="text-xs font-bold underline" style={{ color: NAVY }}>
                            EACP approval required
                          </Link>
                        )}
                        {previewMessages[launch.id] ? (
                          <p role="status" className="mt-2 max-w-56 text-xs text-neutral-600">
                            {previewMessages[launch.id]}
                          </p>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
