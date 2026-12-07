import { gunzipSync, gzipSync } from 'node:zlib';
import {
  airtableConfigured,
  airtableCreate,
  airtableUpdate,
  airtableQuery,
  airtableUpsertByField,
  escapeAirtableString,
} from '@/lib/data/airtable-client';

const TABLE = process.env.AIRTABLE_CREATIVE_STUDIO_TABLE ?? 'Creative Studio';
const COMPRESSED_PREFIX = 'ea:gzip-base64:';
const COMPRESS_THRESHOLD = 60_000;

type MemoryRow = {
  payload: string;
  organizationId: string;
  title?: string;
  updatedAt: string;
};

const globalForStudio = globalThis as typeof globalThis & {
  __eaCreativeStudioMemory?: Map<string, MemoryRow>;
};

function studioMemory(): Map<string, MemoryRow> {
  if (!globalForStudio.__eaCreativeStudioMemory) {
    globalForStudio.__eaCreativeStudioMemory = new Map();
  }
  return globalForStudio.__eaCreativeStudioMemory;
}

function encodePayload(value: unknown): string {
  const json = JSON.stringify(value);
  if (json.length < COMPRESS_THRESHOLD) return json;
  return `${COMPRESSED_PREFIX}${gzipSync(Buffer.from(json, 'utf8')).toString('base64')}`;
}

function decodePayload<T>(payload: string): T {
  if (!payload.startsWith(COMPRESSED_PREFIX)) return JSON.parse(payload) as T;
  const compressed = Buffer.from(payload.slice(COMPRESSED_PREFIX.length), 'base64');
  return JSON.parse(gunzipSync(compressed).toString('utf8')) as T;
}

export function studioRecordKey(recordType: 'campaign' | 'brand' | 'media' | 'experience', id: string): string {
  return `${recordType}:${id}`;
}

const RECORD_TYPE_LABEL: Record<'campaign' | 'brand' | 'media' | 'experience', string> = {
  campaign: 'Campaign',
  brand: 'Brand',
  media: 'Media',
  experience: 'Experience',
};

export type SaveStudioRecordResult = {
  ok: boolean;
  /** True when Airtable is configured and the upsert succeeded. */
  persistedToAirtable: boolean;
  error?: string;
};

export function clearStudioMemoryKey(
  recordType: 'campaign' | 'brand' | 'media' | 'experience',
  id: string,
): void {
  studioMemory().delete(studioRecordKey(recordType, id));
}

export async function saveStudioRecord(input: {
  recordType: 'campaign' | 'brand' | 'media' | 'experience';
  id: string;
  organizationId: string;
  payload: unknown;
  title?: string;
}): Promise<SaveStudioRecordResult> {
  const key = studioRecordKey(input.recordType, input.id);
  const updatedAt = new Date().toISOString();
  const payload = encodePayload(input.payload);
  studioMemory().set(key, {
    payload,
    organizationId: input.organizationId,
    title: input.title,
    updatedAt,
  });

  if (!airtableConfigured()) {
    return { ok: true, persistedToAirtable: false, error: 'Airtable not configured' };
  }

  try {
    const saved = await airtableUpsertByField(
      TABLE,
      'Record Key',
      key,
      {
        'Record Key': key,
        'Record Type': RECORD_TYPE_LABEL[input.recordType],
        'Organization ID': input.organizationId,
        Title: input.title ?? input.id,
        'Payload JSON': payload,
        'Updated At': updatedAt,
      },
      true,
    );
    if (!saved) {
      return { ok: false, persistedToAirtable: false, error: 'Airtable upsert returned empty' };
    }
    return { ok: true, persistedToAirtable: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Airtable save failed';
    console.error('[creative-studio] Airtable save failed:', err);
    return { ok: false, persistedToAirtable: false, error: message };
  }
}

/** Load from Airtable only (skips memory cache). Used to verify durable writes. */
export async function loadStudioRecordFromAirtable<T>(
  recordType: 'campaign' | 'brand' | 'media' | 'experience',
  id: string,
): Promise<T | null> {
  if (!airtableConfigured()) return null;

  const key = studioRecordKey(recordType, id);
  try {
    const formula = `{Record Key}='${escapeAirtableString(key)}'`;
    const records = await airtableQuery(TABLE, { filterByFormula: formula, maxRecords: 1 });
    const raw = records[0]?.fields?.['Payload JSON'];
    if (typeof raw !== 'string' || !raw.trim()) return null;
    return decodePayload<T>(raw);
  } catch (err) {
    console.error('[creative-studio] Airtable durable load failed:', err);
    return null;
  }
}

export async function loadStudioRecord<T>(
  recordType: 'campaign' | 'brand' | 'media' | 'experience',
  id: string,
): Promise<T | null> {
  const key = studioRecordKey(recordType, id);
  const cached = studioMemory().get(key);
  if (cached) {
    try {
      return decodePayload<T>(cached.payload);
    } catch {
      return null;
    }
  }

  if (!airtableConfigured()) return null;

  try {
    const formula = `{Record Key}='${escapeAirtableString(key)}'`;
    const records = await airtableQuery(TABLE, { filterByFormula: formula, maxRecords: 1 });
    const raw = records[0]?.fields?.['Payload JSON'];
    if (typeof raw !== 'string' || !raw.trim()) return null;

    const parsed = decodePayload<T>(raw);
    studioMemory().set(key, {
      payload: raw,
      organizationId: String(records[0]?.fields?.['Organization ID'] ?? 'ea'),
      title: String(records[0]?.fields?.Title ?? ''),
      updatedAt: String(records[0]?.fields?.['Updated At'] ?? new Date().toISOString()),
    });
    return parsed;
  } catch (err) {
    console.error('[creative-studio] Airtable load failed:', err);
    return null;
  }
}

export async function listStudioRecords<T>(
  recordType: 'campaign' | 'brand' | 'media' | 'experience',
  organizationId: string,
): Promise<T[]> {
  const prefix = `${recordType}:`;
  const fromMemory = [...studioMemory().entries()]
    .filter(([key, row]) => key.startsWith(prefix) && row.organizationId === organizationId)
    .map(([, row]) => {
      try {
        return decodePayload<T>(row.payload);
      } catch {
        return null;
      }
    })
    .filter((row): row is T => row !== null);

  if (!airtableConfigured()) return fromMemory;

  try {
    const formula = `AND({Record Type}='${RECORD_TYPE_LABEL[recordType]}',{Organization ID}='${escapeAirtableString(organizationId)}')`;
    const records = await airtableQuery(TABLE, {
      filterByFormula: formula,
      maxRecords: 100,
      sortField: 'Updated At',
      sortDirection: 'desc',
    });

    const fromAirtable = records
      .map((record) => {
        const raw = record.fields?.['Payload JSON'];
        const recordKey = String(record.fields?.['Record Key'] ?? '');
        if (typeof raw !== 'string' || !recordKey) return null;
        studioMemory().set(recordKey, {
          payload: raw,
          organizationId,
          title: String(record.fields?.Title ?? ''),
          updatedAt: String(record.fields?.['Updated At'] ?? ''),
        });
        try {
          return decodePayload<T>(raw);
        } catch {
          return null;
        }
      })
      .filter((row): row is T => row !== null);

    return fromAirtable.length ? fromAirtable : fromMemory;
  } catch (err) {
    console.error('[creative-studio] Airtable list failed:', err);
    return fromMemory;
  }
}

export async function listAllStudioRecords<T>(
  recordType: 'campaign' | 'brand' | 'media' | 'experience',
): Promise<T[]> {
  const prefix = `${recordType}:`;
  const fromMemory = [...studioMemory().entries()]
    .filter(([key]) => key.startsWith(prefix))
    .map(([, row]) => {
      try {
        return decodePayload<T>(row.payload);
      } catch {
        return null;
      }
    })
    .filter((row): row is T => row !== null);

  if (!airtableConfigured()) return fromMemory;

  try {
    const formula = `{Record Type}='${RECORD_TYPE_LABEL[recordType]}'`;
    const records = await airtableQuery(TABLE, {
      filterByFormula: formula,
      maxRecords: 100,
      sortField: 'Updated At',
      sortDirection: 'desc',
    });
    const rows = records
      .map((record) => {
        const raw = record.fields?.['Payload JSON'];
        const recordKey = String(record.fields?.['Record Key'] ?? '');
        if (typeof raw !== 'string' || !recordKey) return null;
        studioMemory().set(recordKey, {
          payload: raw,
          organizationId: String(record.fields?.['Organization ID'] ?? 'ea'),
          title: String(record.fields?.Title ?? ''),
          updatedAt: String(record.fields?.['Updated At'] ?? ''),
        });
        try {
          return decodePayload<T>(raw);
        } catch {
          return null;
        }
      })
      .filter((row): row is T => row !== null);
    return rows.length ? rows : fromMemory;
  } catch (err) {
    console.error('[creative-studio] Airtable list-all failed:', err);
    return fromMemory;
  }
}

/** Strict release-boundary reads never use memory or the Airtable TTL cache,
 * and distinguish a missing record from an unavailable provider. */
async function strictStudioRow(recordType:'campaign'|'brand'|'media'|'experience',id:string){
 if(!airtableConfigured())throw Error('Durable storage unavailable');
 const key=studioRecordKey(recordType,id);
 const rows=await airtableQuery(TABLE,{filterByFormula:`{Record Key}='${escapeAirtableString(key)}'`,maxRecords:2,fresh:true,strict:true});
 if(rows.length>1)throw Error('Duplicate durable records');
 const row=rows[0];
 if(!row)return null;
 if(row.fields['Record Key']!==key||typeof row.fields['Payload JSON']!=='string'||!row.fields['Payload JSON'].trim())throw Error('Malformed durable record');
 return {row,payload:decodePayload<any>(row.fields['Payload JSON'])};
}
export async function loadStudioRecordStrict<T>(recordType:'campaign'|'brand'|'media'|'experience',id:string,organizationId?:string):Promise<T|null>{
 const found=await strictStudioRow(recordType,id);
 if(!found)return null;
 if(organizationId&&found.row.fields['Organization ID']!==organizationId)throw Error('Durable record tenant mismatch');
 return found.payload as T;
}
const stable=(v:any):string=>JSON.stringify(v,(_key,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
/** Caller must hold the existing distributed project/tenant lease. */
export async function saveStudioRecordStrict(input:{recordType:'campaign'|'brand'|'media'|'experience';id:string;organizationId:string;title:string;payload:unknown;expected:unknown}){
 const current=await strictStudioRow(input.recordType,input.id);
 if(current&&current.row.fields['Organization ID']!==input.organizationId)throw Error('Durable record tenant mismatch');
 if(stable(current?.payload??null)!==stable(input.expected))throw Error('Durable record changed');
 const fields={'Record Key':studioRecordKey(input.recordType,input.id),'Record Type':RECORD_TYPE_LABEL[input.recordType],'Organization ID':input.organizationId,Title:input.title,'Payload JSON':encodePayload(input.payload),'Updated At':new Date().toISOString()};
 const row=current?await airtableUpdate(TABLE,current.row.id,fields,true):await airtableCreate(TABLE,fields,true);
 if(!row)throw Error('Durable write unavailable');
 const after=await loadStudioRecordStrict(input.recordType,input.id,input.organizationId);
 if(stable(after)!==stable(input.payload))throw Error('Durable record readback mismatch');
 clearStudioMemoryKey(input.recordType,input.id);
 return after;
}
/** Bounded fail-closed inventory; never assume an incomplete list means no live page. */
export async function listStudioRecordsStrict<T>(recordType:'experience',organizationId:string):Promise<T[]>{
 if(!airtableConfigured())throw Error('Durable storage unavailable');
 const rows=await airtableQuery(TABLE,{filterByFormula:`AND({Record Type}='${RECORD_TYPE_LABEL[recordType]}',{Organization ID}='${escapeAirtableString(organizationId)}')`,maxRecords:100,fresh:true,strict:true});
 if(rows.length>=100)throw Error('Tenant inventory exceeds bounded review');
 return rows.map(row=>{
  if(row.fields['Organization ID']!==organizationId||typeof row.fields['Payload JSON']!=='string')throw Error('Durable record tenant mismatch');
  return decodePayload<T>(row.fields['Payload JSON']);
 });
}
