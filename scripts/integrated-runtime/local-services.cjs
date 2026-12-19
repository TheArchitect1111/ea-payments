'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const dbPath = process.env.EA_RUNTIME_DB_PATH;
const auditPath = process.env.EA_RUNTIME_AUDIT_PATH;
if (!dbPath || !auditPath) throw new Error('EA local synthetic service requires explicit isolated database and audit paths');
const allowedBase = process.env.EA_RUNTIME_AIRTABLE_BASE;
const blockedHosts = new Set();
const nativeFetch = globalThis.fetch.bind(globalThis);

function readState() {
  return JSON.parse(fs.readFileSync(dbPath, 'utf8'));
}
function writeState(state) {
  const tmp = `${dbPath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(state, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, dbPath);
}
function audit(event) {
  fs.appendFileSync(auditPath, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`, { mode: 0o600 });
}
function unescapeFormula(value) { return value.replace(/\\'/g, "'").replace(/\\\\/g, '\\'); }
function evalFormula(formula, record) {
  const f = String(formula || '').trim();
  if (!f) return true;
  if (f.startsWith('AND(') && f.endsWith(')')) return splitArgs(f.slice(4, -1)).every((part) => evalFormula(part, record));
  if (f.startsWith('OR(') && f.endsWith(')')) return splitArgs(f.slice(3, -1)).some((part) => evalFormula(part, record));
  let match = /^RECORD_ID\(\)='((?:\\.|[^'])*)'$/.exec(f);
  if (match) return record.id === unescapeFormula(match[1]);
  match = /^(LOWER\()?\{([^}]+)\}\)?='((?:\\.|[^'])*)'$/.exec(f);
  if (!match) return false;
  const actual = String(record.fields?.[match[2]] ?? '');
  const expected = unescapeFormula(match[3]);
  return match[1] ? actual.toLowerCase() === expected.toLowerCase() : actual === expected;
}
function splitArgs(s) {
  const out = []; let depth = 0; let quoted = false; let escaped = false; let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (ch === "'") quoted = !quoted;
    else if (!quoted && ch === '(') depth++;
    else if (!quoted && ch === ')') depth--;
    else if (!quoted && depth === 0 && ch === ',') { out.push(s.slice(start, i).trim()); start = i + 1; }
  }
  out.push(s.slice(start).trim()); return out;
}
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
function tenantFor(state, table, record) {
  const fields = record?.fields || {};
  const slug = fields['Portal Slug'] || fields['Tenant Slug'];
  if (slug) return String(slug);
  const links = fields['Client Record'];
  if (Array.isArray(links) && links[0]) {
    const client = (state.tables['Client Records'] || []).find((row) => row.id === links[0]);
    return String(client?.fields?.['Portal Slug'] || 'unknown');
  }
  if (table === 'Client Records') return String(fields['Portal Slug'] || 'unknown');
  return 'shared-synthetic';
}
async function localAirtable(input, init = {}) {
  const url = new URL(typeof input === 'string' ? input : input.url);
  if (url.protocol !== 'https:' || url.hostname !== 'api.airtable.com') {
    audit({ type: 'network-denied', host: url.hostname, method: init.method || 'GET' });
    throw new Error(`EA integrated-runtime blocked outbound network access to ${url.hostname}`);
  }
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts.length < 3 || parts[0] !== 'v0' || parts[1] !== allowedBase) {
    audit({ type: 'service-denied', host: url.hostname, path: url.pathname });
    return jsonResponse({ error: 'Local synthetic service base mismatch' }, 403);
  }
  const table = parts[2]; const recordId = parts[3]; const method = String(init.method || 'GET').toUpperCase();
  const state = readState();
  if (state.disabledTables?.includes(table)) {
    audit({ type: 'service-disabled', table, method, tenant: 'unknown' });
    return jsonResponse({ error: `Synthetic table ${table} is disabled` }, 503);
  }
  state.tables[table] ||= [];
  let result; let tenant = 'shared-synthetic';
  if (method === 'GET') {
    if (recordId) {
      const record = state.tables[table].find((row) => row.id === recordId);
      result = record ? { ...record } : null;
      tenant = tenantFor(state, table, record);
      if (!record) result = { error: { type: 'NOT_FOUND' } };
    } else {
      const formula = url.searchParams.get('filterByFormula') || '';
      const records = state.tables[table].filter((row) => evalFormula(formula, row));
      tenant = records[0] ? tenantFor(state, table, records[0]) : tenantFromFormula(formula);
      result = { records: records.map((row) => ({ ...row })) };
    }
  } else if (method === 'POST') {
    const body = JSON.parse(String(init.body || '{}'));
    const incoming = Array.isArray(body.records) ? body.records : [body];
    const created = incoming.map((item) => {
      const row = { id: `recRT${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`, createdTime: new Date().toISOString(), fields: item.fields || {} };
      state.tables[table].push(row); tenant = tenantFor(state, table, row); return row;
    });
    writeState(state); result = { records: created };
  } else if (method === 'PATCH') {
    const body = JSON.parse(String(init.body || '{}'));
    if (recordId) {
      const row = state.tables[table].find((item) => item.id === recordId);
      if (!row) return jsonResponse({ error: 'Record missing' }, 404);
      row.fields = { ...row.fields, ...(body.fields || {}) }; tenant = tenantFor(state, table, row); result = row;
    } else {
      const updates = Array.isArray(body.records) ? body.records : [];
      const updated = updates.map((item) => {
        const row = state.tables[table].find((r) => r.id === item.id);
        if (!row) return null;
        row.fields = { ...row.fields, ...(item.fields || {}) }; tenant = tenantFor(state, table, row); return row;
      }).filter(Boolean);
      result = { records: updated };
    }
    writeState(state);
  } else if (method === 'DELETE' && recordId) {
    const before = state.tables[table].length;
    state.tables[table] = state.tables[table].filter((row) => row.id !== recordId);
    result = { id: recordId, deleted: state.tables[table].length !== before };
    writeState(state);
  } else return jsonResponse({ error: 'Unsupported synthetic method' }, 405);
  audit({ type: 'synthetic-service', table, method, tenant, status: result?.error ? 404 : 200 });
  return jsonResponse(result, result?.error ? 404 : 200);
}
function tenantFromFormula(formula) {
  const m = /\{Portal Slug\}='((?:\\.|[^'])*)'/.exec(formula) || /\{Portal Slug\}\}='((?:\\.|[^'])*)'/.exec(formula);
  return m ? unescapeFormula(m[1]) : 'shared-synthetic';
}

globalThis.fetch = async function guardedFetch(input, init) {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw);
  if (url.hostname === 'api.airtable.com') return localAirtable(input, init);
  if (['127.0.0.1', 'localhost', '::1'].includes(url.hostname)) return nativeFetch(input, init);
  blockedHosts.add(url.hostname);
  audit({ type: 'network-denied', host: url.hostname, method: init?.method || 'GET' });
  throw new Error(`EA integrated-runtime local-only network policy blocked ${url.hostname}`);
};
globalThis.__EA_RUNTIME = Object.freeze({
  control(action, table) {
    const state = readState();
    if (action === 'disable') state.disabledTables = [...new Set([...(state.disabledTables || []), table])];
    else if (action === 'restore') state.disabledTables = (state.disabledTables || []).filter((name) => name !== table);
    else throw new Error('Unsupported control action');
    writeState(state); audit({ type: 'runtime-control', action, table, tenant: 'harness' });
  },
  blockedHosts: () => [...blockedHosts],
});
