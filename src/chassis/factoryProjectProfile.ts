import { factoryProjectWorkflowMode, resolveFactoryPreviewOrganizationId } from '../../lib/factory-synthetic-project-access.mjs';
import { factoryPreviewStoreFromEnvironment, factorySyntheticStoreFromEnvironment } from '../../lib/factory-synthetic-project-store-loader.mjs';
import { createFactoryLifecycleAdapter } from './adapters/factory-lifecycle.adapter';
import { createFactoryPreviewAdapter, factoryPreviewRoutes } from './adapters/factory-preview.adapter';
import { createFactoryPreviewProjectAdapter } from './adapters/factory-preview-project.adapter';
import { createFactoryProjectAdapter } from './adapters/factory-project.adapter';
import type { FactoryProject, FactoryProjectAccessContext, FactoryProjectDevelopmentProfile, FactoryProjectModuleId, FactoryProjectWorkflowProfile } from './FactoryProjectInterface';

/**
 * The intentionally small synthetic-project profile. It does not instantiate
 * any of the fourteen client/provider/payment bricks or imply certification.
 */
export function createFactoryProjectDevelopmentProfile(): FactoryProjectDevelopmentProfile {
  if (factoryProjectWorkflowMode() !== 'development') {
    throw new Error('EA Factory project Chassis profile requires explicit loopback-only synthetic development mode.');
  }
  const store = factorySyntheticStoreFromEnvironment();
  const projects = createFactoryProjectAdapter(store);
  const preview = createFactoryPreviewAdapter(projects);
  const lifecycle = createFactoryLifecycleAdapter(projects, store);
  return {
    id: 'ea-factory-project-development',
    mode: 'development-only',
    adapters: [projects, preview, lifecycle],
    projects,
    preview,
    lifecycle,
    close: () => store.close(),
  };
}

function previewContext(context: FactoryProjectAccessContext): FactoryProjectAccessContext {
  return { ...context, organizationId: resolveFactoryPreviewOrganizationId(context.organizationId) };
}

function publicProject(project: FactoryProject | null, context: FactoryProjectAccessContext): FactoryProject | null {
  if (!project) return null;
  const state = { ...project.state };
  if (state.organizationId === project.organizationId) state.organizationId = context.organizationId;
  return { ...project, organizationId: context.organizationId, state };
}

/**
 * Request-scoped async profile. Dev wraps the existing SQLite adapters; only
 * explicitly enabled Vercel Preview creates the Supabase adapter. There is no
 * fallback between storage modes.
 */
export async function createFactoryProjectWorkflowProfile(): Promise<FactoryProjectWorkflowProfile> {
  const mode = factoryProjectWorkflowMode();
  if (mode === 'development') {
    const development = createFactoryProjectDevelopmentProfile();
    return {
      id: 'ea-factory-project-workflow', mode,
      projects: {
        async create(context, input) { return development.projects.create(context, input); },
        async get(context, projectId) { return development.projects.get(context, projectId); },
        async updateModuleState(context, projectId, moduleId, patch) { return development.projects.updateModuleState(context, projectId, moduleId, patch); },
      },
      preview: {
        routes: development.preview.routes,
        async resolve(context, projectId, moduleId, portalSlug) { return development.preview.resolve(context, projectId, moduleId, portalSlug); },
      },
      lifecycle: {
        async pause(context, projectId) { return development.lifecycle.pause(context, projectId); },
        async resume(context, projectId) { return development.lifecycle.resume(context, projectId); },
      },
      async close() { development.close(); },
    };
  }
  if (mode !== 'preview') {
    throw Object.assign(new Error('Factory project workflow is unavailable outside local synthetic development or explicit protected Preview.'), { status: 404 });
  }

  const store = await factoryPreviewStoreFromEnvironment();
  const projects = createFactoryPreviewProjectAdapter(store);
  async function transition(context: FactoryProjectAccessContext, projectId: string, action: 'pause' | 'resume') {
    return publicProject(await projects.transition(previewContext(context), projectId, action), context);
  }
  return {
    id: 'ea-factory-project-workflow', mode,
    projects: {
      async create(context, input) { return publicProject(await projects.create(previewContext(context), input), context)!; },
      async get(context, projectId) { return publicProject(await projects.get(previewContext(context), projectId), context); },
      async updateModuleState(context, projectId, moduleId, patch) {
        return publicProject(await projects.updateModuleState(previewContext(context), projectId, moduleId, patch), context);
      },
    },
    preview: {
      routes: factoryPreviewRoutes,
      async resolve(context, projectId, moduleId: FactoryProjectModuleId, portalSlug) {
        const project = await projects.get(previewContext(context), projectId);
        if (!project || project.portalSlug !== portalSlug) return null;
        return { project: publicProject(project, context)!, href: factoryPreviewRoutes(project)[moduleId] };
      },
    },
    lifecycle: {
      pause(context, projectId) { return transition(context, projectId, 'pause'); },
      resume(context, projectId) { return transition(context, projectId, 'resume'); },
    },
    close: () => store.close(),
  };
}
