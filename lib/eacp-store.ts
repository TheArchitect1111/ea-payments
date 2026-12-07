import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import { getAirtableApiKey } from './integration-env';
import { createEACPTransactionalStore } from './eacp-transactional-store.mjs';
import type { EACPApprovalRecord, EACPAuditEvent, EACPCodexHandoffRecord, EACPLaunchRecord } from './eacp-launch';
import { createFactoryPreviewSupabaseStore } from './factory-preview-supabase-store.mjs';
import { resolveFactoryPreviewOrganizationId } from './factory-synthetic-project-access.mjs';

export type EACPStoreContext = {
  organizationId: string;
  actor: { email: string };
};

export type EACPStoreData = {
  version: number;
  updatedAt: string;
  launches: EACPLaunchRecord[];
  approvals: EACPApprovalRecord[];
  codexHandoffs: EACPCodexHandoffRecord[];
  auditEvents: EACPAuditEvent[];
};

const DEFAULT_STORE: EACPStoreData = {
  version: 0,
  updatedAt: '',
  launches: [],
  approvals: [],
  codexHandoffs: [],
  auditEvents: [],
};

const STORE_FILE_NAME = process.env.EACP_STORE_FILE_NAME || 'eacp-store.json';
const STORE_FILE = process.env.VERCEL
  ? path.join(os.tmpdir(), STORE_FILE_NAME)
  : path.join(/* turbopackIgnore: true */ process.cwd(), '.data', STORE_FILE_NAME);
const AIRTABLE_BASE_ID = process.env.AIRTABLE_PAYMENTS_BASE_ID ?? 'appv0YoLIMY45fmDA';
const AIRTABLE_TABLE = process.env.EACP_AIRTABLE_TABLE?.trim();
const AIRTABLE_KEY_FIELD = process.env.EACP_AIRTABLE_KEY_FIELD?.trim() || 'Key';
const AIRTABLE_PAYLOAD_FIELD = process.env.EACP_AIRTABLE_PAYLOAD_FIELD?.trim() || 'Payload';
const isolatedTest = process.env.EACP_STORE_STAGE4_TEST === '1';
const STORE_RECORD_KEY = isolatedTest
  ? 'eacp-store-stage4-test-v1'
  : 'eacp-store-v1';
const PREFIX = 'gzip:v1:';

function encodeStore(data: EACPStoreData): string {
  const json = JSON.stringify(data);
  const payload = isolatedTest || json.length > 90000
    ? PREFIX + gzipSync(Buffer.from(json, 'utf8')).toString('base64')
    : json;
  if (payload.length > 95000) {
    throw new Error('EACP storage capacity exceeded');
  }
  return payload;
}

function decodeStore(payload: string): Partial<EACPStoreData> {
  const json = payload.startsWith(PREFIX)
    ? gunzipSync(Buffer.from(payload.slice(PREFIX.length), 'base64')).toString('utf8')
    : payload;
  return JSON.parse(json);
}

export class EACPStoreConflictError extends Error {
  code = 'EACP_STORE_CONFLICT';

  constructor() {
    super('EACP store update conflict. Reload the launch and retry.');
  }
}

export class EACPPersistenceConfigurationError extends Error {
  code = 'EACP_PERSISTENCE_NOT_CONFIGURED';
  status = 503;

  constructor(message = 'EACP durable persistence is not configured. Set Airtable environment variables before writing launches in production.') {
    super(message);
  }
}

export class EACPPreviewContextRequiredError extends Error {
  code = 'EACP_PREVIEW_CONTEXT_REQUIRED';
  status = 403;

  constructor() {
    super('Authenticated Preview organization and actor context are required for EACP persistence.');
  }
}

export function eacpStoreContextForAdmin(user?: { email?: string; orgId?: string } | null): EACPStoreContext | undefined {
  if (!isFactoryPreviewEACPEnabled()) return undefined;
  if (!user?.email?.trim() || !user.orgId?.trim()) throw new EACPPreviewContextRequiredError();
  return {
    organizationId: resolveFactoryPreviewOrganizationId(user.orgId.trim()),
    actor: { email: user.email.trim().toLowerCase() },
  };
}

let factoryPreviewEACPStore: ReturnType<typeof createFactoryPreviewSupabaseStore> | undefined;

export function isFactoryPreviewEACPEnabled(environment = process.env) {
  return environment.VERCEL === '1' &&
    environment.VERCEL_ENV === 'preview' &&
    environment.EA_FACTORY_PREVIEW_STORAGE === '1';
}

function isVercelPreview(environment = process.env) {
  return environment.VERCEL === '1' && environment.VERCEL_ENV === 'preview';
}

function getFactoryPreviewEACPStore(context?: EACPStoreContext) {
  if (!isFactoryPreviewEACPEnabled()) {
    if (isVercelPreview()) {
      throw new EACPPersistenceConfigurationError('EACP Preview storage is disabled; refusing to fall back to Airtable or local files.');
    }
    return null;
  }
  if (!context || typeof context.organizationId !== 'string' || typeof context.actor?.email !== 'string') {
    throw new EACPPreviewContextRequiredError();
  }
  factoryPreviewEACPStore ??= createFactoryPreviewSupabaseStore();
  return factoryPreviewEACPStore;
}

let productionTransactionalStore: ReturnType<typeof createEACPTransactionalStore> | undefined;
function getProductionTransactionalStore() {
  if (process.env.VERCEL !== '1' || process.env.VERCEL_ENV !== 'production' ||
      process.env.EACP_PRODUCTION_STORAGE !== 'postgres' || isolatedTest) return null;
  productionTransactionalStore ??= createEACPTransactionalStore();
  return productionTransactionalStore;
}

async function readTransactionalStore(store: ReturnType<typeof createEACPTransactionalStore>): Promise<EACPStoreData> {
  try {
    return await store.read() as EACPStoreData;
  } catch {
    throw new EACPPersistenceConfigurationError('Transactional EACP storage unavailable; fallback refused.');
  }
}

export async function readEACPStore(context?: EACPStoreContext): Promise<EACPStoreData> {
  const previewStore = getFactoryPreviewEACPStore(context);
  if (previewStore) {
    const data = await previewStore.readEACPStore(context);
    return data ? normalizeStore(data as Partial<EACPStoreData>) : structuredClone(DEFAULT_STORE);
  }

  const transactional = getProductionTransactionalStore();
  if (transactional) return readTransactionalStore(transactional);

  const airtable = await readAirtableStore();
  if (airtable) return airtable;
  if (requiresDurablePersistence()) {
    throw new EACPPersistenceConfigurationError(
      'Durable EACP storage unavailable; local fallback refused.'
    );
  }

  try {
    const raw = await readFile(STORE_FILE, 'utf8');
    return normalizeStore(JSON.parse(raw) as Partial<EACPStoreData>);
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

export async function writeEACPStore(data: EACPStoreData, expectedVersion?: number, context?: EACPStoreContext): Promise<void> {
  const previewStore = getFactoryPreviewEACPStore(context);
  if (previewStore) {
    if (expectedVersion === undefined) {
      throw new TypeError('Preview EACP writes require an expected version.');
    }
    try {
      await previewStore.writeEACPStore(data, expectedVersion, context);
    } catch (error) {
      if (typeof error === 'object' && error && 'status' in error && error.status === 409) {
        throw new EACPStoreConflictError();
      }
      throw error;
    }
    return;
  }

  const transactional = getProductionTransactionalStore();
  if (transactional) {
    try {
      await transactional.write(data, expectedVersion);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'EACP_STORE_CONFLICT') {
        throw new EACPStoreConflictError();
      }
      throw new EACPPersistenceConfigurationError('Transactional EACP write refused or unavailable.');
    }
    return;
  }
  if (requiresDurablePersistence() && !isolatedTest) {
    throw new EACPPersistenceConfigurationError('Legacy Airtable EACP writes disabled; transactional cutover required.');
  }
  const wroteAirtable = await writeAirtableStore(data, expectedVersion);
  if (wroteAirtable) return;

  if (requiresDurablePersistence()) {
    throw new EACPPersistenceConfigurationError();
  }

  if (expectedVersion !== undefined) {
    const current = await readFileStore();
    if (current.version !== expectedVersion) throw new EACPStoreConflictError();
  }

  await mkdir(path.dirname(STORE_FILE), { recursive: true });
  await writeFile(STORE_FILE, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export async function updateEACPStore(
  mutator: (data: EACPStoreData) => void | false | Promise<void | false>,
  context?: EACPStoreContext,
): Promise<EACPStoreData> {
  const data = await readEACPStore(context);
  const expectedVersion = data.version;
  const result = await mutator(data);
  if (result === false) return data;
  data.version = expectedVersion + 1;
  data.updatedAt = new Date().toISOString();
  await writeEACPStore(data, expectedVersion, context);
  return data;
}

async function readAirtableStore(): Promise<EACPStoreData | null> {
  const key = getAirtableApiKey();
  if (!key || !AIRTABLE_TABLE) return null;

  try {
    const params = new URLSearchParams({
      maxRecords: '2',
      filterByFormula: `{${AIRTABLE_KEY_FIELD}}='${STORE_RECORD_KEY}'`,
    });
    const res = await fetch(`https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(AIRTABLE_TABLE)}?${params}`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json() as { records?: Array<{ fields?: Record<string, unknown> }> };
    if (!Array.isArray(data.records) || data.records.length > 1) return null;
    if (data.records.length === 0) return structuredClone(DEFAULT_STORE);
    const payload = data.records[0]?.fields?.[AIRTABLE_PAYLOAD_FIELD];
    if (typeof payload !== 'string') return null;
    return normalizeStore(decodeStore(payload));
  } catch {
    return null;
  }
}

async function writeAirtableStore(data: EACPStoreData, expectedVersion?: number): Promise<boolean> {
  const key = getAirtableApiKey();
  if (!key || !AIRTABLE_TABLE) return false;

  try {
    const payload = encodeStore(data);
    const existing = await findAirtableStoreRecord(key);
    if (expectedVersion !== undefined) {
      const current = await readAirtableStore();
      if (!current) return false;
      if (current.version !== expectedVersion) throw new EACPStoreConflictError();
    }

    const body = JSON.stringify({
      fields: {
        [AIRTABLE_KEY_FIELD]: STORE_RECORD_KEY,
        [AIRTABLE_PAYLOAD_FIELD]: payload,
      },
    });
    const url = existing
      ? `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(AIRTABLE_TABLE)}/${existing}`
      : `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(AIRTABLE_TABLE)}`;
    const res = await fetch(url, {
      method: existing ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body,
    });
    return res.ok;
  } catch (error) {
    if (error instanceof EACPStoreConflictError) throw error;
    return false;
  }
}

async function readFileStore(): Promise<EACPStoreData> {
  try {
    const raw = await readFile(STORE_FILE, 'utf8');
    return normalizeStore(JSON.parse(raw) as Partial<EACPStoreData>);
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

async function findAirtableStoreRecord(key: string): Promise<string | null> {
  const params = new URLSearchParams({
    maxRecords: '2',
    filterByFormula: `{${AIRTABLE_KEY_FIELD}}='${STORE_RECORD_KEY}'`,
  });
  const res = await fetch(`https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(AIRTABLE_TABLE ?? '')}?${params}`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('EACP record lookup failed');
  const data = await res.json() as { records?: Array<{ id: string }> };
  if (!Array.isArray(data.records) || data.records.length > 1) {
    throw new Error('EACP record integrity failure');
  }
  return data.records?.[0]?.id ?? null;
}

function normalizeStore(parsed: Partial<EACPStoreData>): EACPStoreData {
  const launches = Array.isArray(parsed.launches) ? parsed.launches : [];
  const embeddedAuditEvents = launches.flatMap((launch) => Array.isArray(launch.auditTrail) ? launch.auditTrail : []);
  const auditEvents = Array.isArray(parsed.auditEvents) ? parsed.auditEvents : embeddedAuditEvents;

  return {
    version: Number.isFinite(parsed.version) ? Number(parsed.version) : 0,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    launches,
    approvals: Array.isArray(parsed.approvals) ? parsed.approvals : [],
    codexHandoffs: Array.isArray(parsed.codexHandoffs) ? parsed.codexHandoffs : [],
    auditEvents,
  };
}

function requiresDurablePersistence() {
  return process.env.VERCEL === '1' || process.env.VERCEL === 'true';
}

/** Live Principal requires the actual durable approval, never a local fallback. */
export async function readDurableProductionEACPStore():Promise<EACPStoreData>{
 if(process.env.VERCEL!=='1'||process.env.VERCEL_ENV!=='production')throw new EACPPersistenceConfigurationError();
 const transactional=getProductionTransactionalStore();
 if(!transactional)throw new EACPPersistenceConfigurationError('Live Principal requires transactional EACP storage.');
 return readTransactionalStore(transactional);
}
