import type { FactoryPreviewAdapter, FactoryProjectAccessContext, FactoryProjectAdapter, FactoryProjectModuleId } from '../FactoryProjectInterface';

const ROUTE_SUFFIX: Record<FactoryProjectModuleId, string> = {
  dashboard: '',
  amplifi: '/amplifi',
  'update-hub': '/updates',
};

export function createFactoryPreviewAdapter(projects: FactoryProjectAdapter): FactoryPreviewAdapter {
  function routes(project: { projectId: string; portalSlug: string }) {
    return factoryPreviewRoutes(project);
  }

  return {
    id: 'factory-project-previews',
    routes,
    resolve(context: FactoryProjectAccessContext, projectId: string, moduleId: FactoryProjectModuleId, portalSlug: string) {
      if (!Object.hasOwn(ROUTE_SUFFIX, moduleId)) return null;
      const project = projects.get(context, projectId);
      if (!project || project.portalSlug !== portalSlug) return null;
      return { project, href: routes(project)[moduleId] };
    },
  };
}

export function factoryPreviewRoutes(project: { projectId: string; portalSlug: string }) {
  const base = `/portal/${encodeURIComponent(project.portalSlug)}`;
  const query = `?factoryProjectId=${encodeURIComponent(project.projectId)}`;
  return {
    dashboard: `${base}${ROUTE_SUFFIX.dashboard}${query}`,
    amplifi: `${base}${ROUTE_SUFFIX.amplifi}${query}`,
    'update-hub': `${base}${ROUTE_SUFFIX['update-hub']}${query}`,
  };
}
