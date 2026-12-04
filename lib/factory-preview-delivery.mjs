const modules = ['dashboard', 'amplifi', 'update-hub'];

export function evaluateSyntheticPreviewDelivery(project, audit) {
  const timestamps = modules.map((module) => Date.parse(project.state?.modules?.[module]?.lastCheckpoint));
  const completeAudit = audit.length === project.revision && audit.every((event, index) =>
    event.projectId === project.projectId &&
    event.organizationId === project.organizationId &&
    event.revision === index + 1,
  );
  const actions = audit.map((event) => event.action);
  const pausedAt = actions.indexOf('paused');
  const resumedAt = actions.indexOf('resumed', pausedAt + 1);
  const checks = {
    durableLifecycle: completeAudit && project.status === 'ACTIVE' &&
      actions[0] === 'created' && pausedAt > 0 && resumedAt > pausedAt,
    moduleCheckpoints: timestamps.every((time) => time >= Date.parse(project.createdAt)) &&
      actions.filter((action) => action === 'module-updated').length >= modules.length,
  };
  return {
    ok: Object.values(checks).every(Boolean),
    scope: 'synthetic-preview',
    projectId: project.projectId,
    revision: project.revision,
    checks,
  };
}
