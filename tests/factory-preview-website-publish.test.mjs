import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFactoryPreviewSupabaseStore, FACTORY_PREVIEW_RUNTIME_ROLE } from '../lib/factory-preview-supabase-store.mjs';

const secret = Buffer.alloc(32, 0x31).toString('base64url');
const tenantA = { organizationId: 'org_preview_tenant-a', actor: { email: 'publisher@example.invalid' } };
const tenantB = { organizationId: 'org_preview_tenant-b', actor: { email: 'other@example.invalid' } };
const projectId = 'proj-syn-preview-site-a';
const projectSlug = 'preview-site-a';

function approvedPuckData() {
  return {
    root: { props: { experienceDirectorReview: { approvalStatus: 'Approved', scores: { overall: 84 } } } },
    content: [{ type: 'EAHero', props: { title: 'Synthetic preview site' } }],
    zones: {},
  };
}

function fakePool({ membership = { role: 'staff', status: 'active' } } = {}) {
  const calls = [];
  const projects = new Map([
    [`${tenantA.organizationId}:${projectId}`, {
      organization_id: tenantA.organizationId,
      project_id: projectId,
      portal_slug: projectSlug,
      status: 'ACTIVE',
      revision: 1,
      state_json: { synthetic: true },
      created_at: '2026-11-28T00:00:00.000Z',
      updated_at: '2026-11-28T00:00:00.000Z',
    }],
  ]);
  const pages = new Map();
  return {
    calls,
    projects,
    pages,
    async connect() {
      return {
        async query(sql, values = []) {
          const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();
          calls.push({ sql: normalized, values });
          if (['begin', 'commit', 'rollback'].includes(normalized) || normalized.startsWith('set local role')) {
            return { rows: [] };
          }
          if (normalized.includes('session_user as login_role')) {
            return { rows: [{
              login_role: FACTORY_PREVIEW_RUNTIME_ROLE,
              is_superuser: false,
              bypasses_rls: false,
              has_ayf_private_schema_access: false,
              has_ayf_private_table_access: false,
            }] };
          }
          if (normalized.startsWith("select set_config('ea_factory_preview.organization_id'")) return { rows: [] };
          if (normalized.startsWith('select role, status from ea_factory_preview.memberships')) {
            return { rows: membership ? [membership] : [] };
          }
          if (normalized.includes('from ea_factory_preview.website_pages')) {
            const page = [...pages.values()].find(row =>
              row.organization_id === values[0] && row.project_id === values[1],
            );
            return { rows: page ? [page] : [] };
          }
          if (normalized.startsWith('select organization_id, project_id, portal_slug')) {
            const row = projects.get(`${values[0]}:${values[1]}`);
            return { rows: row ? [row] : [] };
          }
          if (normalized.startsWith('insert into ea_factory_preview.website_pages')) {
            const page = {
              organization_id: values[0],
              project_id: values[1],
              portal_slug: values[2],
              page_id: values[3],
              title: 'Home',
              status: 'published',
              puck_data: JSON.parse(values[4]),
              published_at: '2026-12-02T00:00:00.000Z',
              updated_at: '2026-12-02T00:00:00.000Z',
            };
            pages.set(page.portal_slug, page);
            return { rows: [page] };
          }
          if (normalized.includes('from ea_factory_preview.read_published_website_site($1)')) {
            const page = pages.get(values[0]);
            return { rows: page ? [{
              page_id: page.page_id,
              portal_slug: page.portal_slug,
              title: page.title,
              status: page.status,
              puck_data: page.puck_data,
              published_at: page.published_at,
              updated_at: page.updated_at,
            }] : [] };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };
}

function store(pool) {
  return createFactoryPreviewSupabaseStore({ pool, contextSecret: secret });
}

test('Preview page persistence is tenant-scoped, active-project-only, and derives identifiers', async () => {
  const pool = fakePool();
  const previewStore = store(pool);
  const page = await previewStore.writePublishedWebsitePage(projectId, approvedPuckData(), tenantA);
  assert.equal(page.portalSlug, projectSlug);
  assert.equal(page.pageId, `exp-home-${projectSlug}`);
  assert.equal(page.status, 'published');
  const insert = pool.calls.find(call => call.sql.startsWith('insert into ea_factory_preview.website_pages'));
  assert.deepEqual(insert.values.slice(0, 4), [
    tenantA.organizationId,
    projectId,
    projectSlug,
    `exp-home-${projectSlug}`,
  ]);
  assert.ok(pool.calls.some(call =>
    call.sql.includes('set_config') && call.values[0] === tenantA.organizationId &&
    call.values[1] === tenantA.actor.email,
  ));
  assert.equal(await previewStore.writePublishedWebsitePage(projectId, approvedPuckData(), tenantB), null);
});

test('Preview page persistence blocks inactive projects and unapproved Director reviews', async () => {
  const pausedPool = fakePool();
  pausedPool.projects.get(`${tenantA.organizationId}:${projectId}`).status = 'PAUSED';
  await assert.rejects(
    store(pausedPool).writePublishedWebsitePage(projectId, approvedPuckData(), tenantA),
    /Paused projects cannot publish/,
  );
  assert.equal(pausedPool.calls.some(call => call.sql.startsWith('insert into ea_factory_preview.website_pages')), false);

  const unapproved = approvedPuckData();
  unapproved.root.props.experienceDirectorReview.approvalStatus = 'Needs Refinement';
  const deniedPool = fakePool();
  await assert.rejects(
    store(deniedPool).writePublishedWebsitePage(projectId, unapproved, tenantA),
    /Experience Director approval is required/,
  );
  assert.equal(deniedPool.calls.some(call => call.sql.startsWith('insert into ea_factory_preview.website_pages')), false);
});

test('public Preview reads return only published page content through the scoped function', async () => {
  const pool = fakePool();
  const previewStore = store(pool);
  await previewStore.writePublishedWebsitePage(projectId, approvedPuckData(), tenantA);
  const page = await previewStore.readPublishedWebsitePage(projectSlug);
  assert.equal(page.portalSlug, projectSlug);
  assert.equal(page.status, 'published');
  assert.equal(page.puckData.content[0].props.title, 'Synthetic preview site');
  assert.equal(Object.hasOwn(page, 'organizationId'), false);
  assert.equal(Object.hasOwn(page, 'projectId'), false);
  assert.equal(await previewStore.readPublishedWebsitePage('not a slug'), null);
  const read = pool.calls.find(call => call.sql.includes('read_published_website_site($1)'));
  assert.deepEqual(read.values, [projectSlug]);
});

test('authenticated page lookup is scoped to the publisher tenant and project', async () => {
  const pool = fakePool();
  const previewStore = store(pool);
  await previewStore.writePublishedWebsitePage(projectId, approvedPuckData(), tenantA);
  const ownPage = await previewStore.readPublishedWebsitePageForProject(projectId, tenantA);
  assert.equal(ownPage.pageId, `exp-home-${projectSlug}`);
  assert.equal(await previewStore.readPublishedWebsitePageForProject(projectId, tenantB), null);
});

test('Preview publisher/read paths stay isolated and retain the mandatory Director gate', async () => {
  const publisher = await readFile(new URL('../lib/factory-publish-website.ts', import.meta.url), 'utf8');
  const gate = await readFile(new URL('../lib/website-publish-gate.ts', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../supabase/migrations/20261202160000_factory_preview_website_pages.sql', import.meta.url), 'utf8');
  const route = await readFile(new URL('../app/api/admin/factory/publish-website/route.ts', import.meta.url), 'utf8');
  const launchProjectRoute = await readFile(new URL('../app/api/ea-factory/launch/[id]/preview-project/route.ts', import.meta.url), 'utf8');
  const launchesClient = await readFile(new URL('../app/admin/ea-factory/launches/LaunchesClient.tsx', import.meta.url), 'utf8');
  const signInPage = await readFile(new URL('../app/factory-preview/sign-in/page.tsx', import.meta.url), 'utf8');
  const signInForm = await readFile(new URL('../app/factory-preview/sign-in/sign-in-form.tsx', import.meta.url), 'utf8');
  const deliveryPage = await readFile(new URL('../app/factory-preview/delivery/[slug]/[projectId]/page.tsx', import.meta.url), 'utf8');

  assert.match(publisher, /isFactoryPreviewStorageEnabled\(\)/);
  assert.match(publisher, /buildFactoryConceptPack\(project\)/);
  assert.match(publisher, /factoryPreviewStoreFromEnvironment/);
  assert.match(publisher, /Authenticated Preview publisher context is required/);
  assert.doesNotMatch(publisher, /resolveSession|next\/headers/);
  assert.match(gate, /readPublishedWebsitePage\(slug\)/);
  assert.match(gate, /writePublishedWebsitePage\(/);
  assert.match(gate, /Experience Builder republish is unavailable in isolated Preview/);
  assert.match(gate, /process\.env\.VERCEL_URL/);
  assert.match(gate, /factory-preview\/sign-in\?mode=client&next=/);
  assert.match(gate, /factory-preview\/delivery\/\$\{slug\}\/\$\{input\.previewProjectId\}/);
  assert.match(route, /resolveFactoryProjectAdminScope\(req\)/);
  assert.match(route, /isFactorySyntheticSameOrigin\(req\)/);
  assert.match(route, /previewContext,/);
  assert.match(route, /factory-preview\/delivery\/\$\{result\.portalSlug\}\/\$\{projectId\}/);
  assert.match(launchProjectRoute, /launch\.status !== 'approved'/);
  assert.match(launchProjectRoute, /resolveFactoryProjectAdminScope\(request\)/);
  assert.match(launchProjectRoute, /existing\.state\.eacpLaunchId !== launch\.id/);
  assert.match(publisher, /EACP approval is required before website publishing/);
  assert.match(launchesClient, /Create \/ open project/);
  assert.match(launchesClient, /Publish through Director gate/);
  assert.match(signInPage, /safeNext/);
  assert.match(signInPage, /proj-syn-/);
  assert.match(signInForm, /window\.location\.assign\(next\)/);
  assert.match(deliveryPage, /resolveFactoryPreviewPrincipal[\s\S]*'client'/);
  assert.match(deliveryPage, /principal\.portalSlug !== slug/);
  assert.match(deliveryPage, /encodeURIComponent\(deliveryPath\)/);
  assert.ok(gate.indexOf('assertExperienceDirectorPublishGate(directorReview)') <
    gate.indexOf('writePublishedWebsitePage('));
  assert.match(migration, /unique \(portal_slug\)/i);
  assert.match(migration, /force row level security/i);
  assert.match(migration, /read_published_website_site/);
  assert.match(migration, /An active Preview project is required/);
  assert.match(migration, /or \(case[\s\S]*end\) then/i);
  assert.doesNotMatch(migration, /grant\s+[^;]*\s+to\s+(?:public|anon|authenticated|service_role)\s*;/i);
  const publicReader = migration.split('create function ea_factory_preview.read_published_website_site')[1];
  assert.ok(publicReader);
  assert.match(publicReader, /p\.status = 'published'/);
  assert.match(publicReader, /jsonb_build_object/);
  assert.doesNotMatch(publicReader, /organization_id|project_id|experienceDirectorReview|websiteSite/i);
});
