import type { FactoryLifecycleAdapter, FactoryProjectAccessContext, FactoryProjectAdapter } from '../FactoryProjectInterface';

type Store = { transition(projectId: string, action: 'pause' | 'resume', context: FactoryProjectAccessContext): unknown };

export function createFactoryLifecycleAdapter(projects: FactoryProjectAdapter, store: Store): FactoryLifecycleAdapter {
  return {
    id: 'factory-project-lifecycle',
    pause(context, projectId) {
      if (!projects.get(context, projectId)) return null;
      return store.transition(projectId, 'pause', context) as ReturnType<FactoryProjectAdapter['get']>;
    },
    resume(context, projectId) {
      if (!projects.get(context, projectId)) return null;
      return store.transition(projectId, 'resume', context) as ReturnType<FactoryProjectAdapter['get']>;
    },
  };
}
