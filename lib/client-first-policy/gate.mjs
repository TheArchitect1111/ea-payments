import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const policy = JSON.parse(await readFile(new URL('./policy.v1.json', import.meta.url), 'utf8'));
const nonblank = v => typeof v === 'string' && v.trim().length > 0;
const arr = v => Array.isArray(v) ? v : [];
const validId = v => typeof v === 'string' && /^[a-z][a-z0-9_-]{0,79}$/.test(v);
const words = v => typeof v === 'string' ? (v.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) ?? []).length : 0;
const checks = ['buyerOpening', 'sourceFidelity', 'needSolutionTraceability', 'credibleOutcomes', 'commercialClarity', 'mobileOrRequiredFormat'];
const sections = ['client', 'solution', 'investment'];
const claimKinds = new Set(policy.claimKinds);

export function artifactSha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
export const proposalSha256 = proposal => artifactSha256(canonicalJson(proposal));

// Structural preflight; authenticated caller supplies the review evidence separately.
export function reviewProposal(draft, { review, artifactBytes } = {}) {
  const errors = new Set(), warnings = new Set();
  const need = (ok, code) => { if (!ok) errors.add(code); };
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return { status:'BLOCKED', errors:['INVALID_PROPOSAL'], warnings:[] };
  need(draft.policyId === policy.id && validId(draft.id) && nonblank(draft.revision), 'PROPOSAL_ID_OR_POLICY');
  need(nonblank(draft.division) && nonblank(draft.offering) && nonblank(draft.authorId), 'PROPOSAL_OWNER_OR_OFFERING');
  need(draft.mode === 'final' || draft.mode === 'preliminary', 'INVALID_MODE');
  const discovery = draft.discovery ?? {};
  need(nonblank(discovery.client) && nonblank(discovery.context) && nonblank(discovery.consequences), 'DISCOVERY_CONTEXT_MISSING');
  const index = (items, code) => {
    const out = new Map();
    for (const x of arr(items)) {
      if (!x || !validId(x.id) || out.has(x.id)) errors.add(code);
      else out.set(x.id, x);
    }
    return out;
  };
  const sources = index(discovery.sources, 'SOURCE_ID_INVALID_OR_DUPLICATE');
  for (const s of sources.values()) {
    need(policy.sourceKinds.includes(s.kind) && nonblank(s.ref) && nonblank(s.excerpt), 'SOURCE_MISSING_REFERENCE');
    need(typeof s.verified === 'boolean', 'SOURCE_VERIFICATION_UNSPECIFIED');
  }
  const needs = index(discovery.needs, 'NEED_ID_INVALID_OR_DUPLICATE');
  need(needs.size > 0 && arr(discovery.constraints).some(nonblank) && Array.isArray(discovery.unknowns), 'DISCOVERY_REQUIREMENTS_MISSING');
  if (arr(discovery.unknowns).some(x => !nonblank(x?.description) || typeof x?.material !== 'boolean')) errors.add('DISCOVERY_UNCERTAINTY_UNSPECIFIED');
  if (arr(discovery.unknowns).some(x => x?.material === true)) errors.add('MATERIAL_DISCOVERY_GAP');
  for (const n of needs.values()) {
    need(nonblank(n.priority) && nonblank(n.problem) && nonblank(n.desiredOutcome), 'CLIENT_NEED_NOT_DEFINED');
    need(sources.get(n.sourceId)?.verified === true, 'NEED_NOT_VERIFIED');
    need(nonblank(n.baseline?.metric) && (n.baseline?.state === 'measured' || n.baseline?.state === 'unknown'), 'BASELINE_NOT_RECORDED');
    if (n.baseline?.state === 'measured') need(nonblank(n.baseline.value) && sources.get(n.baseline.sourceId)?.kind === 'measurement' && sources.get(n.baseline.sourceId)?.verified === true, 'BASELINE_UNSUPPORTED');
    if (n.baseline?.state === 'unknown') need(nonblank(n.baseline.measurementPlan), 'BASELINE_MEASUREMENT_PLAN_MISSING');
  }
  const claims = index(draft.claims, 'CLAIM_ID_INVALID_OR_DUPLICATE');
  for (const c of claims.values()) {
    const s = sources.get(c.sourceId);
    need(claimKinds.has(c.kind) && nonblank(c.text), 'INVALID_CLAIM');
    if (c.kind === 'assumption') {
      need(nonblank(c.validationPlan), 'UNLABELED_OR_UNTESTED_ASSUMPTION');
      continue;
    }
    need(s?.verified === true, 'UNVERIFIED_CLAIM');
    if (c.kind === 'quote' || c.kind === 'testimonial') {
      need(s?.mayQuote === true && typeof s.excerpt === 'string' && nonblank(c.text) && s.excerpt.includes(c.text), 'QUOTE_UNVERIFIED_OR_NOT_PERMITTED');
      if (c.kind === 'testimonial') need(s?.kind === 'approved_case_study', 'TESTIMONIAL_NOT_APPROVED');
    }
    if (['savings','roi','baseline','outcome'].includes(c.kind)) {
      need(['measurement','approved_case_study'].includes(s?.kind) && nonblank(c.method) && nonblank(c.period), 'OUTCOME_OR_ROI_UNSUPPORTED');
    }
  }
  const solution = index(draft.solution, 'SOLUTION_ID_INVALID_OR_DUPLICATE');
  need(solution.size > 0, 'MISSING_SOLUTION');
  const covers = new Set();
  for (const s of solution.values()) {
    need(nonblank(s.deliverable) && nonblank(s.approach) && nonblank(s.acceptance?.measure) && nonblank(s.acceptance?.target) && nonblank(s.acceptance?.verification), 'SOLUTION_ACCEPTANCE_NOT_MEASURABLE');
    const linked = arr(s.needIds);
    need(linked.length > 0 && linked.every(id => needs.has(id)), 'SOLUTION_NOT_LINKED_TO_NEED');
    linked.filter(id => needs.has(id)).forEach(id => covers.add(id));
  }
  need([...needs.keys()].every(id => covers.has(id)), 'NEED_NOT_ADDRESSED');
  const c = draft.commercial ?? {};
  for (const field of policy.requiredCommercialFields) need(nonblank(c[field]), 'COMMERCIAL_' + field.toUpperCase() + '_MISSING');
  const narration = arr(draft.narrative);
  const exception = draft.formalException;
  const formatted = exception && policy.exceptionKinds.includes(exception.kind) && nonblank(exception.reason) && sources.get(exception.sourceId)?.kind === 'formal_requirement' && sources.get(exception.sourceId)?.verified === true;
  if (exception) need(formatted, 'FORMAL_EXCEPTION_UNDOCUMENTED');
  need(narration.length > 0 && (narration[0]?.section === 'client' || formatted), 'OPENING_NOT_CLIENT_FIRST');
  const counts = { client: 0, solution: 0, investment: 0 };
  for (const block of narration) {
    if (!block || !sections.includes(block.section) || !nonblank(block.text)) { errors.add('NARRATIVE_BLOCK_INVALID'); continue; }
    counts[block.section] += words(block.text);
    const ids = arr(block.claimIds);
    need(ids.every(id => claims.has(id)), 'NARRATIVE_UNKNOWN_CLAIM');
    if (block.section === 'client') need(needs.has(block.needId) && ids.length > 0 && ids.some(id => claims.get(id)?.kind !== 'assumption' && claims.has(id)), 'CLIENT_NARRATIVE_NOT_SOURCE_BOUND');
    for (const id of ids) {
      const claim = claims.get(id);
      need(claim && nonblank(claim.text) && block.text.includes(claim.text), 'CLAIM_NOT_PRESENT_IN_NARRATIVE');
      if (claim?.kind === 'assumption') need(block.text.includes('Assumption: ' + claim.text), 'ASSUMPTION_NOT_LABELED_IN_COPY');
    }
    // Any number in persuasive copy must be linked to a literal supported claim,
    // except listed commercial terms. This deliberately favors a review stop over guessing.
    let residual = block.text;
    for (const id of ids) {
      const claim = claims.get(id);
      if (claim && nonblank(claim.text) && claim.kind !== 'assumption' && sources.get(claim.sourceId)?.verified === true) {
        if (claim.kind === 'quote' || claim.kind === 'testimonial') {
          residual = residual.replaceAll('“' + claim.text + '”', '').replaceAll('"' + claim.text + '"', '');
        }
        residual = residual.replaceAll(claim.text, '');
      }
    }
    if (block.section === 'investment') for (const field of policy.requiredCommercialFields) if (nonblank(c[field])) residual = residual.replaceAll(c[field], '');
    if (/\p{N}|\b(?:roi|payback|return on investment|savings|guaranteed)\b|[“”"]/iu.test(residual)) errors.add('UNSUPPORTED_FIGURE_QUOTE_OR_PROMISE_IN_COPY');
  }
  for (const section of sections) need(counts[section] > 0, 'NARRATIVE_SECTION_MISSING');
  const total = sections.reduce((a, s) => a + counts[s], 0);
  const allocation = Object.fromEntries(sections.map(s => [s, total ? Math.round(100 * counts[s] / total) : 0]));
  if (total && !formatted && sections.some(s => Math.abs(allocation[s] - policy.narrativeTargets[s]) > 15)) warnings.add('CHECK_NARRATIVE_BALANCE');
  if (draft.mode === 'preliminary') {
    warnings.add('PRELIMINARY_NOT_APPROVED_FOR_FINAL_SEND');
    return { status: 'PRELIMINARY_ONLY', errors: [...errors], warnings: [...warnings], allocation };
  }
  const manifestDigest = proposalSha256(draft);
  let artifactDigest;
  if (typeof artifactBytes === 'string' || ArrayBuffer.isView(artifactBytes)) artifactDigest = artifactSha256(artifactBytes);
  need(Boolean(artifactDigest && review?.artifactSha256 === artifactDigest && review?.proposalSha256 === manifestDigest && review?.proposalId === draft.id && review?.revision === draft.revision && review?.policyId === policy.id), 'REVIEW_NOT_BOUND_TO_ARTIFACT');
  need(nonblank(review?.reviewerId) && review.reviewerId.trim().toLowerCase() !== String(draft.authorId ?? '').trim().toLowerCase(), 'INDEPENDENT_REVIEW_REQUIRED');
  need(review?.decision === 'pass' && typeof review?.reviewedAt === 'string' && !Number.isNaN(Date.parse(review.reviewedAt)) && checks.every(k => review.checks?.[k] === true), 'REVIEW_CHECKS_REQUIRED');
  if (formatted) need(review?.formalExceptionAccepted === true, 'FORMAL_EXCEPTION_REVIEW_REQUIRED');
  return { status: errors.size ? 'BLOCKED' : 'READY_FOR_EXISTING_APPROVAL', errors: [...errors], warnings: [...warnings], allocation, artifactSha256: artifactDigest, proposalSha256: manifestDigest };
}
