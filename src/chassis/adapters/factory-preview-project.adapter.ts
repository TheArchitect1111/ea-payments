import type {
  FactoryPreviewProjectAdapter,
  FactoryProjectAccessContext,
  FactoryProjectModuleId,
  FactoryProject,
  FactoryProjectAuditEvent,
} from '../FactoryProjectInterface';

type PreviewStore = {
  createProject(input: Record<string, unknown>): Promise<FactoryProject>;
  getProject(projectId: string, context: FactoryProjectAccessContext): Promise<FactoryProject | null>;
  listProjects(context: FactoryProjectAccessContext): Promise<FactoryProject[]>;
  updateModuleState(projectId: string, moduleId: FactoryProjectModuleId, patch: Record<string, unknown>, context: FactoryProjectAccessContext): Promise<FactoryProject | null>;
  transition(projectId: string, action: 'pause' | 'resume', context: FactoryProjectAccessContext): Promise<FactoryProject | null>;
  listAudit(projectId: string, context: FactoryProjectAccessContext): Promise<FactoryProjectAuditEvent[]>;
};

/** Async Chassis socket; deliberately separate from the synchronous dev-SQLite adapter. */
export function createFactoryPreviewProjectAdapter(store: PreviewStore): FactoryPreviewProjectAdapter {
  return {
    id: 'factory-projects-supabase-preview',
    create(context, input) {
      return store.createProject({
        projectId: input.projectId,
        portalSlug: input.portalSlug,
        state: input.state,
        actor: context.actor,
        organizationId: context.organizationId,
      });
    },
    get: (context, projectId) => store.getProject(projectId, context),
    list: (context) => store.listProjects(context),
    updateModuleState: (context, projectId, moduleId, patch) => store.updateModuleState(projectId, moduleId, patch, context),
    transition: (context, projectId, action) => store.transition(projectId, action, context),
    async recover(context, projectId) {
      const project = await store.getProject(projectId, context);
      if (!project) return null;
      const audit = await store.listAudit(projectId, context);
      return { project, audit, source: 'supabase-preview' };
    },
  };
}
