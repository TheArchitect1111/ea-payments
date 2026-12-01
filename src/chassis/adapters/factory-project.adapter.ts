import type {
  FactoryProject,
  FactoryProjectAccessContext,
  FactoryProjectAdapter,
  FactoryProjectAuditEvent,
  FactoryProjectModuleId,
} from '../FactoryProjectInterface';

type Store = {
  createProject(input: Record<string, unknown>): unknown;
  getProject(projectId: string, context: FactoryProjectAccessContext): unknown;
  listProjects(context: FactoryProjectAccessContext): unknown;
  updateModuleState(projectId: string, moduleId: FactoryProjectModuleId, patch: Record<string, unknown>, context: FactoryProjectAccessContext): unknown;
  listAudit(projectId: string, context: FactoryProjectAccessContext): unknown;
};

export function createFactoryProjectAdapter(store: Store): FactoryProjectAdapter {
  return {
    id: 'factory-projects',
    create(context, input) {
      return store.createProject({
        projectId: input.projectId,
        portalSlug: input.portalSlug,
        state: input.state,
        actor: context.actor,
        organizationId: context.organizationId,
        membership: context.membership,
      }) as FactoryProject;
    },
    get(context, projectId) {
      return store.getProject(projectId, context) as FactoryProject | null;
    },
    list(context) {
      return store.listProjects(context) as FactoryProject[];
    },
    updateModuleState(context, projectId, moduleId, patch) {
      return store.updateModuleState(projectId, moduleId, patch, context) as FactoryProject | null;
    },
    recover(context, projectId) {
      const project = store.getProject(projectId, context) as FactoryProject | null;
      if (!project) return null;
      const audit = store.listAudit(projectId, context) as FactoryProjectAuditEvent[];
      return { project, audit, source: 'local-sqlite' };
    },
  };
}
