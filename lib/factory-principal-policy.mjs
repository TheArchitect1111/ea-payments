// EA Principal Phase 1: pure inspection policy; never executes a capability.
// The caller must establish trusted project identity and grant provenance. No public request may mint a grant.
export function evaluateFactoryPrincipal({environment, grant, context, capabilityId} = {}) {
  const result = (status, reason) => ({status, reason, dispatch: false, projectId: typeof context?.projectId === 'string' ? context.projectId : null, capabilityId: typeof capabilityId === 'string' ? capabilityId : null});
  if (environment !== 'preview') return result('blocked', 'preview-only');
  if (!grant || grant.principal !== 'factory' || grant.mode !== 'inspect' || grant.synthetic !== true || typeof grant.projectId !== 'string' || !grant.projectId.trim()) return result('blocked', 'invalid-inspection-grant');
  if (!context || context.projectId !== grant.projectId) return result('blocked', 'project-scope-mismatch');
  if (!['QUEUED','INTAKE','INTAKE_COMPLETE','RESEARCHING','DISCOVERING','PLANNING','BUILDING','QA','PUBLISHING','GENERATING','UNDER_REVIEW'].includes(context.pipelineStatus)) return result('blocked', 'inactive-or-unknown-project-state');
  if (capabilityId === null) return result('idle', 'registry-has-no-runnable-capability');
  if (['publishing','notification'].includes(capabilityId)) return result('review-required', 'publication-or-notification-gate');
  if (!['intake','research','discovery','planning','production','qa'].includes(capabilityId)) return result('blocked', 'unknown-capability');
  if (!Array.isArray(grant.capabilities) || !grant.capabilities.includes(capabilityId)) return result('blocked', 'capability-not-granted');
  return result('proposed', 'registry-selected-capability-within-inspection-scope');
}
