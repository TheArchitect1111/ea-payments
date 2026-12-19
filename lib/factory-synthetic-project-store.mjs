/**
 * Development-only durable storage for fictional EA Factory projects.
 * It deliberately has no Airtable or provider fallback. Production and Vercel
 * runtimes are rejected before SQLite is opened.
 */
import { mkdirSync, realpathSync, lstatSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { isFactorySyntheticDevelopmentEnabled } from './factory-synthetic-project-access.mjs';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');
const MODULES = new Set(['dashboard', 'amplifi', 'update-hub']);
const ROLE_RANK = { guest: 10, viewer: 20, staff: 30, manager: 40, admin: 50, owner: 60 };
const PROJECT_ID = /^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/;
const ORG_ID = /^rec[A-Za-z0-9]{3,}$/;
const PORTAL_SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/;
const MAX_STATE_BYTES = 64 * 1024;

export class SyntheticProjectAccessError extends Error {
  constructor(message = 'Synthetic project access denied.', status = 403) {
    super(message);
    this.name = 'SyntheticProjectAccessError';
    this.status = status;
  }
}

export function assertActiveSyntheticMembership(actor, membership, organizationId) {
  const actorEmail = typeof actor?.email === 'string' ? actor.email.trim().toLowerCase() : '';
  if (!actorEmail || !organizationId || !ORG_ID.test(organizationId)) {
    throw new SyntheticProjectAccessError('Persisted organization and authenticated actor required.', 403);
  }
  if (!membership || membership.status !== 'active' ||
      membership.organizationId !== organizationId ||
      String(membership.userEmail ?? '').trim().toLowerCase() !== actorEmail) {
    throw new SyntheticProjectAccessError('Active organization membership required.', 403);
  }
  return { email: actorEmail, role: String(membership.role ?? 'guest').toLowerCase(), organizationId };
}

function requireRole(context, minimum) {
  const rank = ROLE_RANK[context.role] ?? 0;
  if (rank < ROLE_RANK[minimum]) throw new SyntheticProjectAccessError('Organization role is not authorized for this operation.', 403);
}

function safeState(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Project state must be a JSON object.');
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_STATE_BYTES) throw new RangeError('Synthetic project state exceeds 64 KiB.');
  const copy = JSON.parse(serialized);
  const pending = [copy];
  const forbidden = /(email|phone|password|credential|secret|token|payment|credit|ssn|tax.?id|access.?key)/i;
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== 'object') continue;
    for (const [key, child] of Object.entries(current)) {
      if (forbidden.test(key)) throw new TypeError(`Synthetic project state cannot contain sensitive field "${key}".`);
      if (child && typeof child === 'object') pending.push(child);
    }
  }
  return copy;
}

function resolveDevelopmentDatabase(databasePath) {
  if (!isFactorySyntheticDevelopmentEnabled()) {
    throw new Error('Synthetic SQLite storage requires explicit loopback-only development mode; it is disabled in production and Vercel runtimes.');
  }
  const configured = databasePath ?? process.env.EA_FACTORY_SYNTHETIC_SQLITE_PATH;
  if (!configured) throw new Error('Set EA_FACTORY_SYNTHETIC_SQLITE_PATH to an isolated .next/ea-factory-synthetic-* directory.');
  const root = path.resolve(process.cwd(), '.next');
  const resolved = path.resolve(configured);
  const relative = path.relative(root, resolved);
  const parts = relative.split(path.sep);
  if (relative.startsWith('..') || path.isAbsolute(relative) || !/^ea-factory-synthetic-[a-zA-Z0-9-]+$/.test(parts[0] ?? '') ||
      parts.length !== 2 || !/^[a-zA-Z0-9._-]+\.sqlite$/.test(parts[1] ?? '')) {
    throw new Error('Synthetic SQLite path must be .next/ea-factory-synthetic-<id>/<name>.sqlite.');
  }
  mkdirSync(path.dirname(resolved), { recursive: true });
  const realRoot = realpathSync(root);
  const realDirectory = realpathSync(path.dirname(resolved));
  const directoryRelative = path.relative(realRoot, realDirectory);
  if (directoryRelative.startsWith('..') || path.isAbsolute(directoryRelative) ||
      !/^ea-factory-synthetic-[a-zA-Z0-9-]+$/.test(directoryRelative)) {
    throw new Error('Synthetic SQLite directory resolves outside .next.');
  }
  try {
    if (lstatSync(resolved).isSymbolicLink()) throw new Error('Synthetic SQLite database cannot be a symbolic link.');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return resolved;
}

export function createSyntheticProjectStore(options = {}) {
  const databasePath = resolveDevelopmentDatabase(options.databasePath);
  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS synthetic_factory_projects (
      project_id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL,
      portal_slug TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ACTIVE','PAUSED')),
      revision INTEGER NOT NULL CHECK (revision >= 1),
      state_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS synthetic_factory_projects_org
      ON synthetic_factory_projects(organization_id, updated_at);
    CREATE TABLE IF NOT EXISTS synthetic_factory_project_audit (
      event_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES synthetic_factory_projects(project_id) ON DELETE CASCADE,
      organization_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('created','module-updated','paused','resumed')),
      from_status TEXT,
      to_status TEXT NOT NULL,
      revision INTEGER NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS synthetic_factory_project_audit_scope
      ON synthetic_factory_project_audit(organization_id, project_id, created_at);
  `);

  function scopedProject(projectId, context) {
    const identity = assertActiveSyntheticMembership(context?.actor, context?.membership, context?.organizationId);
    if (!PROJECT_ID.test(projectId ?? '')) throw new TypeError('Invalid synthetic project ID.');
    const row = db.prepare('SELECT * FROM synthetic_factory_projects WHERE project_id = ? AND organization_id = ?').get(projectId, identity.organizationId);
    return { identity, row };
  }

  function audit(input) {
    db.prepare(`INSERT INTO synthetic_factory_project_audit
      (event_id, project_id, organization_id, actor_email, action, from_status, to_status, revision, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(randomUUID(), input.projectId, input.organizationId, input.actorEmail, input.action,
        input.fromStatus ?? null, input.toStatus, input.revision, JSON.stringify(input.details ?? {}), input.at);
  }

  function transact(callback) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = callback();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch {}
      throw error;
    }
  }

  function mapProject(row) {
    if (!row) return null;
    return {
      projectId: row.project_id,
      organizationId: row.organization_id,
      portalSlug: row.portal_slug,
      status: row.status,
      revision: row.revision,
      state: JSON.parse(row.state_json),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  return {
    databasePath,
    createProject(input) {
      const identity = assertActiveSyntheticMembership(input.actor, input.membership, input.organizationId);
      requireRole(identity, 'admin');
      if (!PROJECT_ID.test(input.projectId ?? '')) throw new TypeError('Project ID must use the proj-syn- prefix.');
      if (!PORTAL_SLUG.test(input.portalSlug ?? '')) throw new TypeError('Invalid synthetic project portal slug.');
      const now = input.at ?? new Date().toISOString();
      const initial = safeState(input.state ?? {});
      if (Object.hasOwn(initial, 'organizationId') && initial.organizationId !== identity.organizationId) {
        throw new SyntheticProjectAccessError('Project state organization does not match authenticated membership.', 403);
      }
      initial.projectId = input.projectId;
      initial.organizationId = identity.organizationId;
      initial.synthetic = true;
      transact(() => {
        db.prepare(`INSERT INTO synthetic_factory_projects
          (project_id, organization_id, portal_slug, status, revision, state_json, created_at, updated_at)
          VALUES (?, ?, ?, 'ACTIVE', 1, ?, ?, ?)`)
          .run(input.projectId, identity.organizationId, input.portalSlug, JSON.stringify(initial), now, now);
        audit({ projectId: input.projectId, organizationId: identity.organizationId, actorEmail: identity.email,
          action: 'created', toStatus: 'ACTIVE', revision: 1, details: { synthetic: true }, at: now });
      });
      return mapProject(db.prepare('SELECT * FROM synthetic_factory_projects WHERE project_id = ?').get(input.projectId));
    },
    getProject(projectId, context) {
      const { row } = scopedProject(projectId, context);
      return mapProject(row);
    },
    listProjects(context) {
      const identity = assertActiveSyntheticMembership(context?.actor, context?.membership, context?.organizationId);
      return db.prepare('SELECT * FROM synthetic_factory_projects WHERE organization_id = ? ORDER BY updated_at DESC')
        .all(identity.organizationId).map(mapProject);
    },
    updateModuleState(projectId, moduleId, patch, context, at = new Date().toISOString()) {
      const { identity, row } = scopedProject(projectId, context);
      if (!row) return null;
      requireRole(identity, 'staff');
      if (!MODULES.has(moduleId)) throw new TypeError('Unknown Factory module.');
      if (row.status !== 'ACTIVE') throw new SyntheticProjectAccessError('Paused synthetic projects cannot be mutated.', 409);
      const nextPatch = safeState(patch);
      const state = JSON.parse(row.state_json);
      state.modules ??= { dashboard: {}, amplifi: {}, 'update-hub': {} };
      state.modules[moduleId] = { ...(state.modules[moduleId] ?? {}), ...nextPatch };
      state.projectId = row.project_id;
      state.organizationId = row.organization_id;
      const revision = row.revision + 1;
      transact(() => {
        db.prepare('UPDATE synthetic_factory_projects SET state_json=?, revision=?, updated_at=? WHERE project_id=? AND organization_id=? AND revision=?')
          .run(JSON.stringify(state), revision, at, projectId, identity.organizationId, row.revision);
        if (db.prepare('SELECT changes() AS count').get().count !== 1) throw new Error('Synthetic project changed concurrently; reload before retrying.');
        audit({ projectId, organizationId: identity.organizationId, actorEmail: identity.email,
          action: 'module-updated', fromStatus: row.status, toStatus: row.status, revision,
          details: { moduleId, changedKeys: Object.keys(nextPatch).sort() }, at });
      });
      return mapProject(db.prepare('SELECT * FROM synthetic_factory_projects WHERE project_id=?').get(projectId));
    },
    transition(projectId, action, context, at = new Date().toISOString()) {
      const { identity, row } = scopedProject(projectId, context);
      if (!row) return null;
      requireRole(identity, 'admin');
      const transitions = { pause: ['ACTIVE', 'PAUSED', 'paused'], resume: ['PAUSED', 'ACTIVE', 'resumed'] };
      const transition = transitions[action];
      if (!transition) throw new TypeError('Lifecycle action must be pause or resume.');
      const [from, to, auditAction] = transition;
      if (row.status !== from) throw new SyntheticProjectAccessError(`Cannot ${action} a project in ${row.status} state.`, 409);
      const revision = row.revision + 1;
      transact(() => {
        db.prepare('UPDATE synthetic_factory_projects SET status=?, revision=?, updated_at=? WHERE project_id=? AND organization_id=? AND revision=?')
          .run(to, revision, at, projectId, identity.organizationId, row.revision);
        if (db.prepare('SELECT changes() AS count').get().count !== 1) throw new Error('Synthetic project changed concurrently; reload before retrying.');
        audit({ projectId, organizationId: identity.organizationId, actorEmail: identity.email,
          action: auditAction, fromStatus: from, toStatus: to, revision, at });
      });
      return mapProject(db.prepare('SELECT * FROM synthetic_factory_projects WHERE project_id=?').get(projectId));
    },
    listAudit(projectId, context) {
      const { identity, row } = scopedProject(projectId, context);
      if (!row) return [];
      return db.prepare(`SELECT event_id AS eventId, project_id AS projectId, organization_id AS organizationId,
        actor_email AS actorEmail, action, from_status AS fromStatus, to_status AS toStatus,
        revision, details_json AS detailsJson, created_at AS createdAt
        FROM synthetic_factory_project_audit WHERE project_id=? AND organization_id=? ORDER BY revision`)
        .all(projectId, identity.organizationId).map(event => ({ ...event, details: JSON.parse(event.detailsJson), detailsJson: undefined }));
    },
    close() { db.close(); },
  };
}

export function factorySyntheticStoreFromEnvironment() {
  return createSyntheticProjectStore();
}
