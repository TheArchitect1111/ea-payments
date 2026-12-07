/**
 * Durable Factory project store for protected Preview deployments.
 *
 * This adapter intentionally requires a dedicated, least-privilege Postgres
 * login for the AYF Sandbox project. It never falls back to SQLite, Airtable,
 * Supabase service_role, Production credentials, or an in-memory store.
 */
import { createHmac } from 'node:crypto';
import { advancePrincipalExecution } from './ea-principal-execution.mjs';
import { runPrincipalRuntime } from './ea-principal-runtime.mjs';

export const FACTORY_PREVIEW_PROJECT_REF = 'yhixbqotpdoxiiosvrrs';
export const FACTORY_PREVIEW_RUNTIME_ROLE = 'ea_factory_preview_runtime';
const FACTORY_PREVIEW_SESSION_POOLER_HOST = 'aws-1-us-east-2.pooler.supabase.com';

export function factoryPreviewPoolerHost(environment = process.env) {
  return environment.VERCEL === '1' && environment.VERCEL_ENV === 'preview'
    ? FACTORY_PREVIEW_SESSION_POOLER_HOST
    : undefined;
}
const FACTORY_GROUP_ROLE = 'ea_factory_preview_app';
const PRIVATE_AYF_SCHEMAS = ['ayf_client_private', 'ayf_delivery_private', 'ayf_workflow_private'];
const PROJECT_ID = /^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/;
const ORGANIZATION_ID = /^org_preview_[a-z0-9][a-z0-9-]{1,60}$/;
const PORTAL_SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/;
const MODULES = new Set(['dashboard', 'amplifi', 'update-hub']);
const ROLE_RANK = { preparer: 10, viewer: 20, staff: 30, manager: 40, admin: 50, owner: 60 };
const MAX_STATE_BYTES = 64 * 1024;
const canonicalJson = value => JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);

function parseContextSecret(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43,}$/.test(value)) {
    throw new FactoryPreviewStoreError('EA_FACTORY_PREVIEW_CONTEXT_SECRET must be a base64url secret of at least 32 bytes.', 503);
  }
  const secret = Buffer.from(value, 'base64url');
  if (secret.length < 32 || secret.toString('base64url') !== value) {
    throw new FactoryPreviewStoreError('EA_FACTORY_PREVIEW_CONTEXT_SECRET is malformed or too short.', 503);
  }
  return secret;
}

export function signFactoryPreviewContext(identity, secret, expiresAt = Math.floor(Date.now() / 1000) + 120) {
  const organizationId = identity?.organizationId;
  const actorEmail = identity?.actorEmail;
  if (!ORGANIZATION_ID.test(organizationId ?? '') || typeof actorEmail !== 'string' || actorEmail !== actorEmail.toLowerCase()) {
    throw new TypeError('A normalized Preview organization and actor are required to sign context.');
  }
  const expiry = String(expiresAt);
  const payload = `ea_factory_preview:v1\n${organizationId}\n${actorEmail}\n${expiry}`;
  const signature = createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  return { expiresAt: expiry, signature };
}

export class FactoryPreviewStoreError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = 'FactoryPreviewStoreError';
    this.status = status;
  }
}

export function validateFactoryPreviewDatabaseUrl(value, sessionPoolerHost) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new FactoryPreviewStoreError('EA_FACTORY_PREVIEW_DATABASE_URL is required.', 503);
  }
  let url;
  try { url = new URL(value); } catch { throw new FactoryPreviewStoreError('Preview database URL is invalid.', 503); }
  let username = '';
  try { username = decodeURIComponent(url.username); } catch { throw new FactoryPreviewStoreError('Preview database URL is invalid.', 503); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      url.hostname.toLowerCase() !== `db.${FACTORY_PREVIEW_PROJECT_REF}.supabase.co` ||
      url.port !== '5432' ||
      username !== FACTORY_PREVIEW_RUNTIME_ROLE ||
      !url.password ||
      (url.pathname && url.pathname !== '/postgres') || url.search || url.hash) {
    throw new FactoryPreviewStoreError('Preview database URL must target the pinned AYF Sandbox host using the dedicated Preview runtime role and no URL options.', 503);
  }
  if (sessionPoolerHost) {
    if (!/^aws-[0-9]+-[a-z]{2}-[a-z]+-[0-9]+\.pooler\.supabase\.com$/.test(sessionPoolerHost)) {
      throw new FactoryPreviewStoreError('Preview session pooler must use the project Connect hostname.', 503);
    }
    url.hostname = sessionPoolerHost;
    url.username = `${FACTORY_PREVIEW_RUNTIME_ROLE}.${FACTORY_PREVIEW_PROJECT_REF}`;
  }
  return url.toString();
}

function normalizeActor(context) {
  const organizationId = typeof context?.organizationId === 'string' ? context.organizationId.trim() : '';
  const actorEmail = typeof context?.actor?.email === 'string' ? context.actor.email.trim().toLowerCase() : '';
  if (!ORGANIZATION_ID.test(organizationId) || !actorEmail || actorEmail.length > 254) {
    throw new FactoryPreviewStoreError('Authenticated Preview actor and Preview organization are required.', 403);
  }
  return { organizationId, actorEmail };
}

function safeState(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Project state must be a JSON object.');
  const json = JSON.stringify(value);
  if (Buffer.byteLength(json, 'utf8') > MAX_STATE_BYTES) throw new RangeError('Preview project state exceeds 64 KiB.');
  const copy = JSON.parse(json);
  const forbidden = /(email|phone|password|credential|secret|token|payment|credit|ssn|tax.?id|access.?key)/i;
  const pending = [copy];
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== 'object') continue;
    for (const [key, child] of Object.entries(current)) {
      if (forbidden.test(key)) throw new TypeError(`Preview project state cannot contain sensitive field "${key}".`);
      if (child && typeof child === 'object') pending.push(child);
    }
  }
  return copy;
}

function mapProject(row) {
  if (!row) return null;
  return {
    projectId: row.project_id,
    organizationId: row.organization_id,
    portalSlug: row.portal_slug,
    status: row.status,
    revision: Number(row.revision),
    state: typeof row.state_json === 'string' ? JSON.parse(row.state_json) : row.state_json,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAudit(row) {
  return {
    eventId: row.event_id,
    projectId: row.project_id,
    organizationId: row.organization_id,
    actorEmail: row.actor_email,
    action: row.action,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    revision: Number(row.revision),
    details: typeof row.details_json === 'string' ? JSON.parse(row.details_json) : row.details_json,
    createdAt: row.created_at,
  };
}

const PROJECT_COLUMNS = `organization_id, project_id, portal_slug, status, revision,
  state_json, created_at, updated_at`;
const AUDIT_COLUMNS = `event_id, project_id, organization_id, actor_email, action,
  from_status, to_status, revision, details_json, created_at`;
const EACP_COLUMNS = `organization_id, version, updated_at, state_json`;
const WEBSITE_PAGE_COLUMNS = `organization_id, project_id, portal_slug, page_id, title,
  status, puck_data, published_at, updated_at`;

function mapPublishedWebsitePage(row) {
  if (!row) return null;
  return {
    projectId: row.project_id,
    portalSlug: row.portal_slug,
    pageId: row.page_id,
    title: row.title,
    status: row.status,
    puckData: typeof row.puck_data === 'string' ? JSON.parse(row.puck_data) : row.puck_data,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  };
}

export function createFactoryPreviewSupabaseStore(options = {}) {
  const contextSecret = parseContextSecret(options.contextSecret ?? process.env.EA_FACTORY_PREVIEW_CONTEXT_SECRET);
  const injectedPool = options.pool;
  const databaseUrl = injectedPool ? null : validateFactoryPreviewDatabaseUrl(
    options.databaseUrl ?? process.env.EA_FACTORY_PREVIEW_DATABASE_URL,
    factoryPreviewPoolerHost(),
  );
  let pool = injectedPool ?? null;
  let ownedPool = false;

  async function getPool() {
    if (pool) return pool;
    const ca = options.databaseCaPem ?? process.env.EA_FACTORY_PREVIEW_DATABASE_CA_PEM;
    if (!ca?.includes('-----BEGIN CERTIFICATE-----')) {
      throw new FactoryPreviewStoreError('EA_FACTORY_PREVIEW_DATABASE_CA_PEM must contain the Sandbox CA certificate.', 503);
    }
    const { Pool } = await import('pg');
    pool = new Pool({
      connectionString: databaseUrl,
      ssl: { ca, rejectUnauthorized: true },
      max: 2,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
      application_name: 'ea_factory_preview',
    });
    ownedPool = true;
    return pool;
  }

  async function verifyConnectionBoundary(client) {
    const result = await client.query(`
      select
        session_user as login_role,
        r.rolsuper as is_superuser,
        r.rolbypassrls as bypasses_rls,
        exists (
          select 1 from pg_namespace n
          where n.nspname = any($1::text[])
            and (has_schema_privilege(session_user, n.oid, 'USAGE')
              or has_schema_privilege(session_user, n.oid, 'CREATE')
              or has_schema_privilege('ea_factory_preview_app', n.oid, 'USAGE')
              or has_schema_privilege('ea_factory_preview_app', n.oid, 'CREATE'))
        ) as has_ayf_private_schema_access,
        exists (
          select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = any($1::text[])
            and c.relkind in ('r', 'p', 'v', 'm', 'f')
            and (has_table_privilege(session_user, c.oid, 'SELECT')
              or has_table_privilege(session_user, c.oid, 'INSERT')
              or has_table_privilege(session_user, c.oid, 'UPDATE')
              or has_table_privilege(session_user, c.oid, 'DELETE')
              or has_table_privilege('ea_factory_preview_app', c.oid, 'SELECT')
              or has_table_privilege('ea_factory_preview_app', c.oid, 'INSERT')
              or has_table_privilege('ea_factory_preview_app', c.oid, 'UPDATE')
              or has_table_privilege('ea_factory_preview_app', c.oid, 'DELETE'))
        ) as has_ayf_private_table_access
      from pg_roles r where r.rolname = session_user
    `, [PRIVATE_AYF_SCHEMAS]);
    const boundary = result.rows?.[0];
    if (!boundary || boundary.login_role !== FACTORY_PREVIEW_RUNTIME_ROLE || boundary.is_superuser || boundary.bypasses_rls ||
        boundary.has_ayf_private_schema_access || boundary.has_ayf_private_table_access) {
      throw new FactoryPreviewStoreError('Preview database role or AYF private-schema isolation check failed.', 503);
    }
  }

  async function scopedTransaction(context, minimumRole, work) {
    const identity = normalizeActor(context);
    const currentPool = await getPool();
    const client = await currentPool.connect();
    try {
      await client.query('begin');
      await verifyConnectionBoundary(client);
      await client.query(`set local role ${FACTORY_GROUP_ROLE}`);
      const signedContext = signFactoryPreviewContext(identity, contextSecret);
      await client.query(`select
        set_config('ea_factory_preview.organization_id', $1, true),
        set_config('ea_factory_preview.actor_email', $2, true),
        set_config('ea_factory_preview.context_expires_at', $3, true),
        set_config('ea_factory_preview.context_signature', $4, true)`,
      [identity.organizationId, identity.actorEmail, signedContext.expiresAt, signedContext.signature]);
      const membership = await client.query(`select role, status from ea_factory_preview.memberships
        where organization_id = $1 and actor_email = $2`, [identity.organizationId, identity.actorEmail]);
      const member = membership.rows?.[0];
      if (!member || member.status !== 'active' || (ROLE_RANK[member.role] ?? 0) < (ROLE_RANK[minimumRole] ?? Infinity) ||
          (member.role === 'preparer' && minimumRole !== 'preparer' && minimumRole !== 'viewer')) {
        throw new FactoryPreviewStoreError('Active Preview organization membership with sufficient role is required.', 403);
      }
      const result = await work(client, identity, member);
      await client.query('commit');
      return result;
    } catch (error) {
      try { await client.query('rollback'); } catch {}
      if (error instanceof FactoryPreviewStoreError) throw error;
      if (error?.code === '23505') throw new FactoryPreviewStoreError('Preview project already exists in this organization.', 409);
      if (error?.code === '42501') throw new FactoryPreviewStoreError('Preview database denied this operation.', 403);
      throw error;
    } finally {
      client.release();
    }
  }

  async function scopedProject(client, projectId, organizationId, forUpdate = false) {
    if (!PROJECT_ID.test(projectId ?? '')) throw new TypeError('Invalid Preview project ID.');
    const result = await client.query(`select ${PROJECT_COLUMNS} from ea_factory_preview.projects
      where organization_id=$1 and project_id=$2${forUpdate ? ' for update' : ''}`,
    [organizationId, projectId]);
    return result.rows?.[0] ?? null;
  }

  return {
    id: 'factory-projects-supabase-preview',
    async ready() {
      const currentPool = await getPool();
      const client = await currentPool.connect();
      try {
        await client.query('begin');
        await verifyConnectionBoundary(client);
        await client.query(`set local role ${FACTORY_GROUP_ROLE}`);
        const result = await client.query(`select to_regclass('ea_factory_preview.memberships') as membership_table,
          to_regclass('ea_factory_preview.projects') as projects_table,
          to_regclass('ea_factory_preview.project_audit') as audit_table,
          to_regclass('ea_factory_preview.eacp_store') as eacp_table,
          to_regclass('ea_factory_preview.website_pages') as website_pages_table,
          to_regprocedure('ea_factory_preview.read_published_website_site(text)') as website_reader,
          ea_factory_preview.context_key_is_configured() as context_key_configured`);
        const row = result.rows?.[0];
        if (!row?.membership_table || !row?.projects_table || !row?.audit_table ||
            !row?.eacp_table || !row?.website_pages_table || !row?.website_reader ||
            !row?.context_key_configured) {
          throw new FactoryPreviewStoreError('Preview storage migration is not fully applied.', 503);
        }
        await client.query('commit');
      } catch (error) {
        try { await client.query('rollback'); } catch {}
        throw error;
      }
      finally { client.release(); }
      return { projectRef: FACTORY_PREVIEW_PROJECT_REF, role: FACTORY_PREVIEW_RUNTIME_ROLE, ayfPrivateAccess: false, signedContextKeyConfigured: true };
    },
    async readAdminMembership(context) {
      return scopedTransaction(context, 'admin', (_client, _identity, member) => member);
    },

    async readEACPStore(context) {
      return scopedTransaction(context, 'viewer', async (client, identity) => {
        const result = await client.query(`select ${EACP_COLUMNS} from ea_factory_preview.eacp_store
          where organization_id=$1`, [identity.organizationId]);
        const row = result.rows?.[0];
        if (!row) return null;
        const state = typeof row.state_json === 'string' ? JSON.parse(row.state_json) : row.state_json;
        return { ...state, version: Number(row.version), updatedAt: row.updated_at };
      });
    },
    async writeEACPStore(data, expectedVersion, context) {
      if (!Number.isInteger(expectedVersion) || expectedVersion < 0 || data?.version !== expectedVersion + 1) {
        throw new TypeError('Preview EACP writes require the next version and an expected version.');
      }
      return scopedTransaction(context, 'staff', async (client, identity) => {
        const result = expectedVersion === 0
          ? await client.query(`insert into ea_factory_preview.eacp_store
              (organization_id, version, updated_at, state_json)
              values ($1,$2,$3,$4::jsonb)
              on conflict (organization_id) do nothing
              returning ${EACP_COLUMNS}`,
            [identity.organizationId, data.version, data.updatedAt, JSON.stringify(data)])
          : await client.query(`update ea_factory_preview.eacp_store
              set version=$1, updated_at=$2, state_json=$3::jsonb
              where organization_id=$4 and version=$5
              returning ${EACP_COLUMNS}`,
            [data.version, data.updatedAt, JSON.stringify(data), identity.organizationId, expectedVersion]);
        if (!result.rows?.[0]) {
          throw new FactoryPreviewStoreError('EACP store update conflict. Reload the launch and retry.', 409);
        }
        return data;
      });
    },
    async writePublishedWebsitePage(projectId, puckData, context) {
      if (!PROJECT_ID.test(projectId ?? '')) throw new TypeError('Invalid Preview project ID.');
      const safePuckData = safeState(puckData);
      const review = safePuckData?.root?.props?.experienceDirectorReview;
      const overall = Number(review?.scores?.overall);
      if (review?.approvalStatus !== 'Approved' || !Number.isFinite(overall) || overall < 80) {
        throw new FactoryPreviewStoreError('Experience Director approval is required before Preview site persistence.', 403);
      }
      return scopedTransaction(context, 'staff', async (client, identity) => {
        const project = await scopedProject(client, projectId, identity.organizationId, true);
        if (!project) return null;
        if (project.status !== 'ACTIVE') {
          throw new FactoryPreviewStoreError('Paused projects cannot publish a Preview website.', 409);
        }
        const pageId = `exp-home-${project.portal_slug}`;
        const result = await client.query(`insert into ea_factory_preview.website_pages
          (organization_id, project_id, portal_slug, page_id, title, status, puck_data)
          values ($1,$2,$3,$4,'Home','published',$5::jsonb)
          on conflict (organization_id, project_id) do update
          set page_id=excluded.page_id, title=excluded.title, status='published',
            puck_data=excluded.puck_data
          where ea_factory_preview.website_pages.portal_slug=excluded.portal_slug
          returning ${WEBSITE_PAGE_COLUMNS}`,
        [identity.organizationId, projectId, project.portal_slug, pageId, JSON.stringify(safePuckData)]);
        if (!result.rows?.[0]) {
          throw new FactoryPreviewStoreError('Preview website slug does not match the project tenant record.', 409);
        }
        return mapPublishedWebsitePage(result.rows[0]);
      });
    },
    async readPublishedWebsitePageForProject(projectId, context) {
      if (!PROJECT_ID.test(projectId ?? '')) throw new TypeError('Invalid Preview project ID.');
      return scopedTransaction(context, 'viewer', async (client, identity) => {
        const result = await client.query(`select ${WEBSITE_PAGE_COLUMNS}
          from ea_factory_preview.website_pages
          where organization_id=$1 and project_id=$2 and status='published'`,
        [identity.organizationId, projectId]);
        return mapPublishedWebsitePage(result.rows?.[0]);
      });
    },
    async readPublishedWebsitePage(portalSlug) {
      if (!PORTAL_SLUG.test(portalSlug ?? '')) return null;
      const currentPool = await getPool();
      const client = await currentPool.connect();
      try {
        await client.query('begin');
        await verifyConnectionBoundary(client);
        await client.query(`set local role ${FACTORY_GROUP_ROLE}`);
        const result = await client.query(`select page_id, portal_slug, title, status, puck_data,
          published_at, updated_at
          from ea_factory_preview.read_published_website_site($1)`, [portalSlug]);
        await client.query('commit');
        const row = result.rows?.[0];
        return row ? {
          portalSlug: row.portal_slug,
          pageId: row.page_id,
          title: row.title,
          status: row.status,
          puckData: typeof row.puck_data === 'string' ? JSON.parse(row.puck_data) : row.puck_data,
          publishedAt: row.published_at,
          updatedAt: row.updated_at,
        } : null;
      } catch (error) {
        try { await client.query('rollback'); } catch {}
        if (error instanceof FactoryPreviewStoreError) throw error;
        if (error?.code === '42501') throw new FactoryPreviewStoreError('Preview website read was denied.', 403);
        throw error;
      } finally {
        client.release();
      }
    },
    async createProject(input) {
      if (!PROJECT_ID.test(input.projectId ?? '')) throw new TypeError('Project ID must use the proj-syn- prefix.');
      if (!PORTAL_SLUG.test(input.portalSlug ?? '')) throw new TypeError('Invalid Preview portal slug.');
      return scopedTransaction({ actor: input.actor, organizationId: input.organizationId }, 'admin', async (client, identity) => {
        const state = safeState(input.state ?? {});
        if (Object.hasOwn(state, 'organizationId') && state.organizationId !== identity.organizationId) {
          throw new FactoryPreviewStoreError('Project state organization does not match active membership.', 403);
        }
        state.projectId = input.projectId;
        state.organizationId = identity.organizationId;
        state.synthetic = true;
        const inserted = await client.query(`insert into ea_factory_preview.projects
          (organization_id, project_id, portal_slug, status, revision, state_json)
          values ($1,$2,$3,'ACTIVE',1,$4::jsonb) returning ${PROJECT_COLUMNS}`,
        [identity.organizationId, input.projectId, input.portalSlug, JSON.stringify(state)]);
        return mapProject(inserted.rows[0]);
      });
    },
    async getProject(projectId, context) {
      return scopedTransaction(context, 'viewer', async (client, identity) => mapProject(await scopedProject(client, projectId, identity.organizationId)));
    },
    // Trusted server-only runner, no client-defined callback or arbitrary actions.
    async applyPrincipalNativeBricks(projectId, context, catalog, standard, run) {
      return scopedTransaction(context, 'admin', async (client, identity) => {
        const row=await scopedProject(client,projectId,identity.organizationId,true);
        if(!row)return null;
        const project=mapProject(row);
        const events=await client.query(`select ${AUDIT_COLUMNS} from ea_factory_preview.project_audit
          where organization_id=$1 and project_id=$2 order by revision`,[identity.organizationId,projectId]);
        const audit=(events.rows??[]).map(mapAudit);
        const guard=runPrincipalRuntime({project,audit,scope:{projectId,organizationId:identity.organizationId},catalog,standard,action:{kind:'activate'}});
        if(!guard.runtime)return {status:guard.status};
        const evidence=await run(safeState(project));
        const includesSimplifi=project.state.principalAssembly.plan.bricks.includes('simplifi');
        const keys=['certifiedAdmission','amplifiGeneration','amplifiReview','updateHubWorkflow','durablePortReadback','replay','crossTenantDenied','staffOnlyDenied','dashboardContent',...(includesSimplifi?['simplifiCapture','simplifiReplay']:[])];
        if(evidence?.version!==2||evidence.scope!=='sandbox-native-engine'||evidence.assemblyDigest!==project.state.principalAssembly.requestDigest||evidence.releaseAuthorized!==false||
          !evidence.records||Object.keys(evidence.records).length!==(includesSimplifi?9:6)||Object.values(evidence.records).some(r=>r.organizationId!==project.organizationId||r.portalSlug!==project.portalSlug)||
          !evidence.checks||Object.keys(evidence.checks).length!==keys.length||!keys.every(k=>evidence.checks[k]===true)||
          evidence.dashboard?.draftCount!==1||evidence.dashboard?.updateCount!==1||evidence.dashboard?.captureCount!==Number(includesSimplifi)||evidence.dashboard?.routedCount!==Number(includesSimplifi))throw new FactoryPreviewStoreError('Native Brick evidence rejected.',409);
        if(canonicalJson(project.state.principalNativeBricks)===canonicalJson(evidence))return {status:'verified-replay',evidence,revision:project.revision};
        const state=safeState({...project.state,principalNativeBricks:evidence});
        const updated=await client.query(`update ea_factory_preview.projects
          set state_json=$1::jsonb, revision=$2, updated_at=$3
          where organization_id=$4 and project_id=$5 and revision=$6 returning ${PROJECT_COLUMNS}`,
          [JSON.stringify(state),project.revision+1,new Date().toISOString(),identity.organizationId,projectId,project.revision]);
        if(!updated.rows?.[0])throw new FactoryPreviewStoreError('Native Brick revision conflict.',409);
        const persisted=mapProject(updated.rows[0]);
        // PostgreSQL jsonb does not preserve object-key order.
        const saved=persisted.state.principalNativeBricks;
        if(canonicalJson(saved)!==canonicalJson(evidence))throw new FactoryPreviewStoreError('Native Brick read-back failed.',503);
        return {status:'verified',evidence:saved,revision:persisted.revision};
      });
    },
    // Synthetic acceptance module operations; no shared portal/provider writes.
    async applyPrincipalRuntime(projectId, context, catalog, standard, action) {
      return scopedTransaction(context, 'admin', async (client, identity) => {
        const row = await scopedProject(client, projectId, identity.organizationId, true);
        if (!row) return null;
        const project = mapProject(row);
        const result = await client.query(`select ${AUDIT_COLUMNS} from ea_factory_preview.project_audit
          where organization_id=$1 and project_id=$2 order by revision`, [identity.organizationId, projectId]);
        const outcome = runPrincipalRuntime({project,audit:(result.rows ?? []).map(mapAudit),
          scope:{projectId,organizationId:identity.organizationId},catalog,standard,action});
        if (!outcome.changed) return outcome;
        const state=safeState({...project.state,principalRuntime:outcome.runtime});
        const updated=await client.query(`update ea_factory_preview.projects
          set state_json=$1::jsonb, revision=$2, updated_at=$3
          where organization_id=$4 and project_id=$5 and revision=$6 returning ${PROJECT_COLUMNS}`,
          [JSON.stringify(state),project.revision+1,new Date().toISOString(),identity.organizationId,projectId,project.revision]);
        if (!updated.rows?.[0]) throw new FactoryPreviewStoreError('Principal runtime revision conflict.',409);
        return {...outcome,revision:project.revision+1};
      });
    },
    // Execute one fixed internal work order transactionally. No client-supplied queue or action.
    async advancePrincipalWork(projectId, context, catalog, standard) {
      return scopedTransaction(context, 'admin', async (client, identity) => {
        const row = await scopedProject(client, projectId, identity.organizationId, true);
        if (!row) return null;
        const project = mapProject(row);
        const result = await client.query(`select ${AUDIT_COLUMNS} from ea_factory_preview.project_audit
          where organization_id=$1 and project_id=$2 order by revision`, [identity.organizationId, projectId]);
        const outcome = advancePrincipalExecution({project,audit:(result.rows ?? []).map(mapAudit),
          scope:{projectId,organizationId:identity.organizationId},catalog,standard});
        if (!outcome.changed) return outcome;
        const state = safeState({...project.state,principalExecution:outcome.execution});
        const updated = await client.query(`update ea_factory_preview.projects
          set state_json=$1::jsonb, revision=$2, updated_at=$3
          where organization_id=$4 and project_id=$5 and revision=$6 returning ${PROJECT_COLUMNS}`,
          [JSON.stringify(state), project.revision+1, new Date().toISOString(), identity.organizationId, projectId, project.revision]);
        if (!updated.rows?.[0]) throw new FactoryPreviewStoreError('Principal work revision conflict.',409);
        return {...outcome,revision:project.revision+1};
      });
    },
    // Consistent read-only supervision snapshot, with admin membership and tenant scoping.
    async readPrincipalSnapshot(projectId, context, includeHealth=false) {
      return scopedTransaction(context, 'admin', async (client, identity) => {
        // Row lock is only for a consistent revision/audit pair; no mutation occurs.
        const row = await scopedProject(client, projectId, identity.organizationId, true);
        if (!row || mapProject(row).state?.synthetic !== true) return null;
        const result = await client.query(`select ${AUDIT_COLUMNS} from ea_factory_preview.project_audit
          where organization_id=$1 and project_id=$2 order by revision`,
          [identity.organizationId, projectId]);
        let health=null;
        if(includeHealth){
          const available=await client.query("select to_regclass('ea_factory_preview.principal_health') is not null as present");
          if(available.rows?.[0]?.present===true){
            const h=await client.query(`select organization_id,project_id,source_revision,status,native_verified,audit_complete,
              checked_at,checks_run,projection_repairs,reason from ea_factory_preview.principal_health
              where organization_id=$1 and project_id=$2`,[identity.organizationId,projectId]);
            health=h.rows?.[0]??null;
          }
        }
        return {project: mapProject(row), audit: (result.rows ?? []).map(mapAudit), ...(includeHealth?{health}:{})};
      });
    },
    // Admin-only Principal assembly checkpoint, isolated from the generic module patch path.
    async savePrincipalAssembly(projectId, expectedRevision, assembly, context) {
      const safeAssembly = safeState(assembly);
      if (safeAssembly.status !== 'assembled-draft-review-required' ||
          safeAssembly.releaseAuthorized !== false || safeAssembly.functionalVerification !== false ||
          safeAssembly.visualFidelityVerified !== false || safeAssembly.projectId !== projectId ||
          !/^[a-f0-9]{64}$/.test(safeAssembly.requestDigest ?? '')) {
        throw new FactoryPreviewStoreError('Principal assembly must be an unverified scoped draft.', 400);
      }
      return scopedTransaction(context, 'admin', async (client, identity) => {
        if (safeAssembly.organizationId !== identity.organizationId) throw new FactoryPreviewStoreError('Principal assembly tenant mismatch.', 403);
        const row = await scopedProject(client, projectId, identity.organizationId, true);
        if (!row) return null;
        if (row.status !== 'ACTIVE') throw new FactoryPreviewStoreError('Paused projects cannot be assembled.', 409);
        const state = typeof row.state_json === 'string' ? JSON.parse(row.state_json) : row.state_json;
        if (state.synthetic !== true) throw new FactoryPreviewStoreError('Synthetic project required.', 403);
        if (state.principalAssembly?.requestDigest === safeAssembly.requestDigest) return mapProject(row);
        if (state.principalAssembly) throw new FactoryPreviewStoreError('Existing assembly requires separate review before replacement.', 409);
        if (Number(row.revision) !== expectedRevision) throw new FactoryPreviewStoreError('Project changed concurrently.', 409);
        state.principalAssembly = safeAssembly;
        const nextState = safeState(state);
        const result = await client.query(`update ea_factory_preview.projects
          set state_json=$1::jsonb, revision=$2, updated_at=$3
          where organization_id=$4 and project_id=$5 and revision=$6
          returning ${PROJECT_COLUMNS}`,
          [JSON.stringify(nextState), expectedRevision+1, new Date().toISOString(), identity.organizationId, projectId, expectedRevision]);
        if (!result.rows?.[0]) throw new FactoryPreviewStoreError('Project changed concurrently.', 409);
        return mapProject(result.rows[0]);
      });
    },
    async listProjects(context) {
      return scopedTransaction(context, 'viewer', async (client, identity) => {
        const result = await client.query(`select ${PROJECT_COLUMNS} from ea_factory_preview.projects
          where organization_id=$1 order by updated_at desc`, [identity.organizationId]);
        return (result.rows ?? []).map(mapProject);
      });
    },
    async updateModuleState(projectId, moduleId, patch, context, at = new Date().toISOString()) {
      if (!MODULES.has(moduleId)) throw new TypeError('Unknown Factory module.');
      const safePatch = safeState(patch);
      return scopedTransaction(context, 'staff', async (client, identity) => {
        const row = await scopedProject(client, projectId, identity.organizationId, true);
        if (!row) return null;
        if (row.status !== 'ACTIVE') throw new FactoryPreviewStoreError('Paused projects cannot be mutated.', 409);
        const state = typeof row.state_json === 'string' ? JSON.parse(row.state_json) : row.state_json;
        state.modules ??= { dashboard: {}, amplifi: {}, 'update-hub': {} };
        state.modules[moduleId] = { ...(state.modules[moduleId] ?? {}), ...safePatch };
        const revision = Number(row.revision) + 1;
        const update = await client.query(`update ea_factory_preview.projects
          set state_json=$1::jsonb, revision=$2, updated_at=$3
          where organization_id=$4 and project_id=$5 and revision=$6
          returning ${PROJECT_COLUMNS}`,
        [JSON.stringify(state), revision, at, identity.organizationId, projectId, row.revision]);
        if (!update.rows?.[0]) throw new FactoryPreviewStoreError('Preview project changed concurrently; reload before retrying.', 409);
        return mapProject(update.rows[0]);
      });
    },
    async transition(projectId, action, context, at = new Date().toISOString()) {
      const choices = { pause: ['ACTIVE', 'PAUSED', 'paused'], resume: ['PAUSED', 'ACTIVE', 'resumed'] };
      const selected = choices[action];
      if (!selected) throw new TypeError('Lifecycle action must be pause or resume.');
      return scopedTransaction(context, 'admin', async (client, identity) => {
        const row = await scopedProject(client, projectId, identity.organizationId, true);
        if (!row) return null;
        const [from, to, auditAction] = selected;
        if (row.status !== from) throw new FactoryPreviewStoreError(`Cannot ${action} a project in ${row.status} state.`, 409);
        const revision = Number(row.revision) + 1;
        const update = await client.query(`update ea_factory_preview.projects
          set status=$1, revision=$2, updated_at=$3
          where organization_id=$4 and project_id=$5 and revision=$6
          returning ${PROJECT_COLUMNS}`,
        [to, revision, at, identity.organizationId, projectId, row.revision]);
        if (!update.rows?.[0]) throw new FactoryPreviewStoreError('Preview project changed concurrently; reload before retrying.', 409);
        return mapProject(update.rows[0]);
      });
    },
    async listAudit(projectId, context) {
      return scopedTransaction(context, 'viewer', async (client, identity) => {
        if (!await scopedProject(client, projectId, identity.organizationId)) return [];
        const result = await client.query(`select ${AUDIT_COLUMNS} from ea_factory_preview.project_audit
          where organization_id=$1 and project_id=$2 order by revision`, [identity.organizationId, projectId]);
        return (result.rows ?? []).map(mapAudit);
      });
    },
    async changeDelivery(projectId, context, { action, artifact, sha256 }) {
      const minimumRole = context?.actor?.role === 'preparer' && action === 'prepare' ? 'preparer' : 'admin';
      return scopedTransaction(context, minimumRole, async (client, identity, member) => {
        if (member.role === 'preparer' && action !== 'prepare') {
          throw new FactoryPreviewStoreError('Preparation identities may only prepare deliveries.', 403);
        }
        const result = await client.query(
          'select ea_factory_preview.change_delivery($1,$2,$3,$4,$5) as delivery',
          [identity.organizationId, projectId, action, artifact ?? null, sha256 ?? null],
        );
        return result.rows[0]?.delivery;
      });
    },
    async reviewDelivery(projectId, context) {
      return scopedTransaction(context, 'admin', async (client, identity) => {
        const result = await client.query('select ea_factory_preview.review_delivery($1,$2) as delivery',[identity.organizationId,projectId]);
        return result.rows[0]?.delivery;
      });
    },
    async clientWorkspace(projectId,portalSlug,context,submit,run) {
      return scopedTransaction(context,'viewer',async(client,identity,member)=>{
        if(member.role!=='viewer')return null;
        const project=mapProject(await scopedProject(client,projectId,identity.organizationId));
        if(!project||project.portalSlug!==portalSlug||project.status!=='ACTIVE'||project.state?.synthetic!==true)return null;
        const d=await client.query('select ea_factory_preview.read_delivery($1,$2,$3) as delivery',[identity.organizationId,projectId,portalSlug]);
        if(!d.rows[0]?.delivery)return null;
        if(submit)await client.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([identity.organizationId,projectId,identity.actorEmail])]);
        const args=[identity.organizationId,projectId,identity.actorEmail,portalSlug];
        const r=await client.query('select records from ea_factory_preview.client_workspace_receipts where organization_id=$1 and project_id=$2 and actor_email=$3 and portal_slug=$4',args);
        const prior=r.rows[0]?.records??{};
        const result=await run({organizationId:identity.organizationId,portalSlug},prior,submit);
        if(submit&&canonicalJson(prior)!==canonicalJson(result.records)){
          const saved=await client.query(`insert into ea_factory_preview.client_workspace_receipts(organization_id,project_id,actor_email,portal_slug,records) values($1,$2,$3,$4,$5::jsonb) on conflict(organization_id,project_id,actor_email) do update set records=excluded.records,updated_at=now() returning records`,[...args,JSON.stringify(result.records)]);
          if(!saved.rows[0]||canonicalJson(saved.rows[0].records)!==canonicalJson(result.records))throw Error('Workspace readback failed');
        }
        return {receipt:result.receipt};
      });
    },
    async readDelivery(projectId, portalSlug, context) {
      return scopedTransaction(context, 'viewer', async (client, identity) => {
        const result = await client.query(
          'select ea_factory_preview.read_delivery($1,$2,$3) as delivery',
          [identity.organizationId, projectId, portalSlug],
        );
        return result.rows[0]?.delivery;
      });
    },
    async close() { if (ownedPool && pool) await pool.end(); },
  };
}
