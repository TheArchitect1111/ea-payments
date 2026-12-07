import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { validateEACPSnapshot } from '../lib/eacp-transactional-store.mjs';

// Check is read-only. Seed requires an explicitly approved dedicated database
// and a quiesced legacy writer; never run against the AYF/EA People databases.
const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--seed')) throw Error('Usage: node scripts/migrate-eacp-transactional.mjs [--seed]');
const seed = args[0] === '--seed';
const key = (process.env.AIRTABLE_API_KEY ?? process.env.AIRTABLE_PAT)?.trim();
const base = process.env.AIRTABLE_PAYMENTS_BASE_ID;
const table = process.env.EACP_AIRTABLE_TABLE;
const keyField = process.env.EACP_AIRTABLE_KEY_FIELD || 'Key';
const payloadField = process.env.EACP_AIRTABLE_PAYLOAD_FIELD || 'Payload';
if (!key || !base || !table) throw Error('Explicit Airtable source configuration required');
if (!/^[A-Za-z0-9 _-]+$/.test(keyField)) throw Error('Invalid source key field');
const params = new URLSearchParams({maxRecords:'2',filterByFormula:`{${keyField}}='eacp-store-v1'`});
const res=await fetch(`https://api.airtable.com/v0/${encodeURIComponent(base)}/${encodeURIComponent(table)}?${params}`,{
  headers:{Authorization:`Bearer ${key}`},cache:'no-store'
});
if (!res.ok) throw Error('Legacy source read failed: '+res.status);
const {records}=await res.json();
if (!Array.isArray(records)||records.length!==1||records[0].fields?.[keyField]!=='eacp-store-v1') throw Error('Exact legacy record required');
const raw=records[0].fields[payloadField];
if(typeof raw!=='string') throw Error('Legacy payload missing');
const json=raw.startsWith('gzip:v1:')?gunzipSync(Buffer.from(raw.slice(8),'base64'),{maxOutputLength:64*1024*1024}).toString('utf8'):raw;
const snapshot=validateEACPSnapshot(JSON.parse(json));
const metadata={sourceRecord:records[0].id,version:snapshot.version,launchCount:snapshot.launches.length,sha256:createHash('sha256').update(raw).digest('hex')};
console.log(JSON.stringify(metadata));
if(!seed) process.exit(0);
if(process.env.EACP_CUTOVER_CONFIRMATION!=='LEGACY_WRITERS_QUIESCED_AND_DEDICATED_DB_APPROVED') throw Error('Explicit cutover confirmation required');
if(process.env.EACP_LEGACY_EXPECTED_SHA256!==metadata.sha256) throw Error('Legacy snapshot changed; refuse cutover');
const host=process.env.EACP_PRODUCTION_DATABASE_HOST;
const ca=process.env.EACP_PRODUCTION_DATABASE_CA_PEM?.replace(/\\n/g,'\n');
const dbUrl=process.env.EACP_PRODUCTION_MIGRATION_DATABASE_URL;
if(!host||!ca?.includes('BEGIN CERTIFICATE')||!dbUrl) throw Error('Approved dedicated migration connection required');
const u=new URL(dbUrl);
const excluded=['yhixbqotpdoxiiosvrrs','wnhgxlubkahglmjckmat','vnfwskwtifdgnfjioyxk','dwygvwnjjaennksddniu','trpfqjdynlvvqboxnvba'];
if(!['postgresql:','postgres:'].includes(u.protocol)||u.hostname!==host||u.search||u.hash||excluded.some(ref=>dbUrl.includes(ref))) throw Error('Database target refused');
const {Pool}=await import('pg');
const pool=new Pool({connectionString:dbUrl,ssl:{ca,rejectUnauthorized:true},max:1,connectionTimeoutMillis:10000,statement_timeout:15000});
const client=await pool.connect();
try{
  await client.query('begin');
  await client.query('lock table ea_eacp.store, ea_eacp.history in access exclusive mode');
  const n=await client.query('select (select count(*) from ea_eacp.store)::int as current_count, (select count(*) from ea_eacp.history)::int as history_count');
  if(n.rows[0].current_count!==0||n.rows[0].history_count!==0)throw Error('Destination is not empty; refusing overwrite');
  await client.query('insert into ea_eacp.store(id,version,payload) values(1,$1,$2::jsonb)',[snapshot.version,json]);
  await client.query('insert into ea_eacp.history(version,payload) values($1,$2::jsonb)',[snapshot.version,json]);
  const proof=await client.query('select (select payload = $1::jsonb from ea_eacp.store where id=1) as head_ok, (select payload = $1::jsonb from ea_eacp.history where version=$2) as history_ok',[json,snapshot.version]);
  if(proof.rows[0].head_ok!==true||proof.rows[0].history_ok!==true)throw Error('Seed readback mismatch');
  await client.query('commit');
  console.log('EACP SEED COMMITTED; original Airtable record unchanged');
}catch(e){await client.query('rollback').catch(()=>{});throw e}
finally{client.release();await pool.end()}
