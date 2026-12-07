export type FactoryProjectModuleId = 'dashboard' | 'amplifi' | 'update-hub';

export type FactoryProjectIdentity = {
  email: string;
  name?: string;
  role?: string;
};

export type FactoryProjectMembership = {
  userEmail: string;
  organizationId: string;
  role: string;
  status: string;
};

export type FactoryProjectAccessContext = {
  actor: FactoryProjectIdentity;
  organizationId: string;
  membership: FactoryProjectMembership;
};

export type FactoryProject = {
  projectId: string;
  organizationId: string;
  portalSlug: string;
  status: 'ACTIVE' | 'PAUSED';
  revision: number;
  state: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type FactoryProjectAuditEvent = {
  eventId: string;
  projectId: string;
  organizationId: string;
  actorEmail: string;
  action: 'created' | 'module-updated' | 'paused' | 'resumed';
  fromStatus: string | null;
  toStatus: string;
  revision: number;
  details: Record<string, unknown>;
  createdAt: string;
};

export type FactoryProjectAdapter = {
  readonly id: 'factory-projects';
  create(context: FactoryProjectAccessContext, input: { projectId: string; portalSlug: string; state?: Record<string, unknown> }): FactoryProject;
  get(context: FactoryProjectAccessContext, projectId: string): FactoryProject | null;
  list(context: FactoryProjectAccessContext): FactoryProject[];
  updateModuleState(context: FactoryProjectAccessContext, projectId: string, moduleId: FactoryProjectModuleId, patch: Record<string, unknown>): FactoryProject | null;
  recover(context: FactoryProjectAccessContext, projectId: string): { project: FactoryProject; audit: FactoryProjectAuditEvent[]; source: 'local-sqlite' | 'supabase-preview' } | null;
};

/** Promise-based durable storage socket for serverless Preview runtimes. */
export type FactoryPreviewProjectAdapter = {
  readonly id: 'factory-projects-supabase-preview';
  create(context: FactoryProjectAccessContext, input: { projectId: string; portalSlug: string; state?: Record<string, unknown> }): Promise<FactoryProject>;
  get(context: FactoryProjectAccessContext, projectId: string): Promise<FactoryProject | null>;
  list(context: FactoryProjectAccessContext): Promise<FactoryProject[]>;
  updateModuleState(context: FactoryProjectAccessContext, projectId: string, moduleId: FactoryProjectModuleId, patch: Record<string, unknown>): Promise<FactoryProject | null>;
  transition(context: FactoryProjectAccessContext, projectId: string, action: 'pause' | 'resume'): Promise<FactoryProject | null>;
  recover(context: FactoryProjectAccessContext, projectId: string): Promise<{ project: FactoryProject; audit: FactoryProjectAuditEvent[]; source: 'supabase-preview' } | null>;
};

export type FactoryPreviewAdapter = {
  readonly id: 'factory-project-previews';
  routes(project: Pick<FactoryProject, 'projectId' | 'portalSlug'>): Record<FactoryProjectModuleId, string>;
  resolve(context: FactoryProjectAccessContext, projectId: string, moduleId: FactoryProjectModuleId, portalSlug: string): { project: FactoryProject; href: string } | null;
};

export type FactoryLifecycleAdapter = {
  readonly id: 'factory-project-lifecycle';
  pause(context: FactoryProjectAccessContext, projectId: string): FactoryProject | null;
  resume(context: FactoryProjectAccessContext, projectId: string): FactoryProject | null;
};

export type FactoryProjectDevelopmentProfile = {
  readonly id: 'ea-factory-project-development';
  readonly mode: 'development-only';
  readonly adapters: readonly [FactoryProjectAdapter, FactoryPreviewAdapter, FactoryLifecycleAdapter];
  readonly projects: FactoryProjectAdapter;
  readonly preview: FactoryPreviewAdapter;
  readonly lifecycle: FactoryLifecycleAdapter;
  close(): void;
};

/** Promise-based request profile shared by local synthetic SQLite and protected Preview storage. */
export type FactoryProjectWorkflowProfile = {
  readonly id: 'ea-factory-project-workflow';
  readonly mode: 'development' | 'preview';
  readonly projects: {
    create(context: FactoryProjectAccessContext, input: { projectId: string; portalSlug: string; state?: Record<string, unknown> }): Promise<FactoryProject>;
    get(context: FactoryProjectAccessContext, projectId: string): Promise<FactoryProject | null>;
    updateModuleState(context: FactoryProjectAccessContext, projectId: string, moduleId: FactoryProjectModuleId, patch: Record<string, unknown>): Promise<FactoryProject | null>;
  };
  readonly preview: {
    routes(project: Pick<FactoryProject, 'projectId' | 'portalSlug'>): Record<FactoryProjectModuleId, string>;
    resolve(context: FactoryProjectAccessContext, projectId: string, moduleId: FactoryProjectModuleId, portalSlug: string): Promise<{ project: FactoryProject; href: string } | null>;
  };
  readonly lifecycle: {
    pause(context: FactoryProjectAccessContext, projectId: string): Promise<FactoryProject | null>;
    resume(context: FactoryProjectAccessContext, projectId: string): Promise<FactoryProject | null>;
  };
  close(): Promise<void>;
};
