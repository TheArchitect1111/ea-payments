import { welcomeKitHash as hash } from '../client-delivery/approved-welcome-kit.mjs';
import { createReviewGate, reviewGateToArtifactDraft } from '../factory-review-gate.mjs';

// Internal drafts only. Approval and publication must be performed by existing delivery controls.
const clean = (v) => typeof v === 'string' ? v.trim() : '';
const required = (v, name, max = 500) => {
  const value = clean(v);
  if (!value || value.length > max || /\[[^\]]+\]/.test(value)) throw new Error('Invalid or unresolved ' + name);
  return value;
};
const list = (v, name, max = 100) => {
  if (!Array.isArray(v) || !v.length || v.length > max) throw new Error('Invalid ' + name);
  return v;
};
const identity = (v, name) => {
  const value = required(v, name, 120);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value)) throw new Error('Invalid ' + name);
  return value;
};
const safeRoute = (v) => {
  const value = required(v, 'route', 500);
  if (!/^\/(?!\/)[A-Za-z0-9/_-]*$/.test(value)) throw new Error('Expected a vetted relative route');
  return value;
};

export function buildWelcomeKitDraft(input, context) {
  if (!input || !context) throw new Error('Missing welcome kit evidence');
  const projectId = identity(context.projectId, 'project');
  if (input.projectId !== projectId) throw new Error('Project mismatch');
  const tenantId = identity(input.tenantId, 'tenant');
  const releaseId = identity(input.releaseId, 'release');
  const role = identity(input.role, 'role');
  const artifacts = Array.isArray(context.artifacts) ? context.artifacts : [];
  const ids = new Set(artifacts.filter(a => a && a.projectId === projectId).map(a => a.id));
  const evidence = (v) => {
    const refs = [...new Set(list(v, 'evidence references').map(x => identity(x, 'evidence ID')))];
    if (refs.some(id => !ids.has(id))) throw new Error('Evidence missing or belongs to another project');
    return refs;
  };
  const solution = required(input.solution, 'solution');
  const outcome = required(input.outcome, 'outcome');
  const support = required(input.support, 'support channel');
  const scopeRefs = evidence(input.scopeEvidenceIds);
  const supportRefs = evidence(input.supportEvidenceIds);
  const tasks = list(input.tasks, 'tasks').map(task => {
    if (task?.enabled !== true || task?.role !== role || task?.releaseId !== releaseId) throw new Error('Task not scoped to enabled release and role');
    return {
      ...(task.topic===undefined?{}:{topic:identity(task.topic,'task topic')}),
      title: required(task.title, 'task title'),
      route: safeRoute(task.route),
      steps: list(task.steps, 'steps', 30).map(s => required(s, 'step', 1000)),
      expected: required(task.expected, 'expected result'),
      evidenceIds: evidence(task.evidenceIds),
    };
  });
  const limitations = Array.isArray(input.limitations) ? input.limitations.map(s => required(s, 'limitation')) : [];
  const body = {
    schemaVersion: 1, projectId, tenantId, releaseId, role,
    welcome: { solution, outcome, firstTask: tasks[0].title, support },
    quickStart: tasks.slice(0, 3),
    guide: tasks,
    training: { format: 'written walkthrough', lessons: tasks.map(t => ({ title: t.title, steps: t.steps, successCheck: t.expected })), videoStatus: 'not_verified' },
    support: { channel: support, evidenceIds: supportRefs, assistantStatus: 'not_certified_for_release' },
    completion: { scopeEvidenceIds: scopeRefs, limitations, status: 'pending_independent_verification' },
  };
  return { ...body, contentHash: hash(body), status: 'draft', publicationAllowed: false };
}

export function attachWelcomeKitReview(result, workOrder, context, at) {
  const draft = buildWelcomeKitDraft(workOrder.payload.welcomeKitEvidence, context);
  const artifact = { ...result.productionArtifact, data: { ...result.productionArtifact.data, welcomeKitDraft: draft } };
  const gate = createReviewGate({
    id: 'reviewgate-welcome-kit-' + hash([workOrder.id, draft.contentHash]).slice(0, 24),
    projectId: draft.projectId,
    gateId: 'welcome-kit-client-approval',
    title: 'Independent welcome kit review',
    description: 'Verify exact release, role, route, evidence, screenshots, privacy and content hash before client delivery.',
    required: true, status: 'pending', deliverableId: result.deliverable.id, workOrderIds: [workOrder.id],
    provenance: { capabilityId: 'production', sourceType: 'report_pack', sourceArtifactIds: [artifact.id, ...draft.completion.scopeEvidenceIds, ...draft.support.evidenceIds, ...draft.guide.flatMap(t => t.evidenceIds)], collectedAt: at, notes: 'Draft hash: ' + draft.contentHash },
  }, at);
  return { ...result, productionArtifact: artifact,
    drafts: [...result.drafts.map(a => a.id === artifact.id ? artifact : a), reviewGateToArtifactDraft(gate)],
    reviewGates: [...result.reviewGates, gate], deliveryBlocked: true,
    metrics: { ...result.metrics, reviewGatesCreated: (result.metrics?.reviewGatesCreated || 0) + 1 },
  };
}
