import { createHash } from 'node:crypto';

const roles = new Set(['owner','admin','manager','staff','viewer','guest']);
const token = v => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(v);
const text = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 1000 && !/\[[^\]]+\]/.test(v);
const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k,canonical(v[k])])) : v;
export const welcomeKitHash = body => createHash('sha256').update(JSON.stringify(canonical(body))).digest('hex');
export function welcomeKitRecordId(tenant, role) {
  if (!token(tenant?.organizationId) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tenant?.portalSlug || '') || !roles.has(role)) throw Error('Invalid welcome kit tenant or role');
  return 'welcome-kit-current-' + welcomeKitHash([tenant.organizationId,tenant.portalSlug,role]);
}

/** Receives only a private server-read record; no request-supplied publication metadata. */
export function selectApprovedWelcomeKit(record, tenant, role) {
  if (!record || !roles.has(role) || record.organizationId !== tenant.organizationId || record.portalSlug !== tenant.portalSlug || record.role !== role || record.state !== 'published' || record.version !== 1) return null;
  const kit = record.kit;
  if (!kit || kit.schemaVersion !== 1 || kit.tenantId !== tenant.organizationId || kit.role !== role || !token(kit.projectId) || !token(kit.releaseId) || kit.releaseId !== record.currentReleaseId || kit.projectId !== record.projectId || kit.status !== 'draft' || kit.publicationAllowed !== false) return null;
  const {contentHash,status,publicationAllowed,...body} = kit;
  const approval = record.approval;
  if (!approval || approval.status !== 'approved' || !token(approval.reviewId) || !token(approval.reviewerId) || !Number.isFinite(Date.parse(approval.approvedAt)) || approval.projectId !== kit.projectId || approval.releaseId !== kit.releaseId || approval.role !== role || approval.contentHash !== contentHash || welcomeKitHash(body) !== contentHash) return null;
  const base = '/portal/' + tenant.portalSlug;
  const safeTask = task => task && text(task.title) && text(task.expected) &&
    typeof task.route === 'string' && /^\/(?!\/)[A-Za-z0-9/_-]*$/.test(task.route) && (task.route === base || task.route.startsWith(base + '/')) &&
    Array.isArray(task.steps) && task.steps.length > 0 && task.steps.length <= 30 && task.steps.every(text);
  if (!kit.welcome || ![kit.welcome.solution,kit.welcome.outcome,kit.welcome.firstTask,kit.support?.channel].every(text) ||
      !Array.isArray(kit.guide) || !kit.guide.length || kit.guide.length > 100 || !kit.guide.every(safeTask) ||
      !Array.isArray(kit.completion?.limitations) || !kit.completion.limitations.every(text)) return null;
  // Project/evidence IDs and review metadata remain private.
  const guide = kit.guide.map(({title,route,steps,expected}) => ({title,route,steps:[...steps],expected}));
  return {solution:kit.welcome.solution,outcome:kit.welcome.outcome,firstTask:guide[0].title,support:kit.support.channel,release:kit.releaseId,approvedAt:approval.approvedAt,quickStart:guide.slice(0,3),guide,limitations:[...kit.completion.limitations]};
}
export function welcomeKitPlainText(kit) {
  return [kit.solution,'Help & Learning Center','Release: '+kit.release,'Reviewed: '+kit.approvedAt,'',kit.outcome,'Start here: '+kit.firstTask,'',...kit.guide.flatMap(t=>[t.title,t.route,...t.steps.map((s,i)=>(i+1)+'. '+s),'Expected: '+t.expected,'']),'Support: '+kit.support,'Known limitations:',...kit.limitations].join('\n');
}
