import pg from 'pg';
import {rootCertificates} from 'node:tls';
import {createHmac,randomUUID} from 'node:crypto';
const project='yhixbqotpdoxiiosvrrs';
const synthetic='org_preview_ea-factory-synthetic';
let pool;
export const SYNTHETIC_PORTAL_SLUG='ea-factory-preview-synthetic';
const CONNECT_PREVIEW_BRANCH='feature/ea-branded-qr-20261201';
export function qrFeatureEnabled(slug){
 if(process.env.VERCEL!=='1'||process.env.VERCEL_ENV!=='preview'||process.env.EA_FACTORY_PREVIEW_STORAGE!=='1'||process.env.EA_BRANDED_QR_PREVIEW==='false')return false;
 // Only the exact isolated development branch can inherit the established Factory Preview enablement.
 // No production or unrelated branch may opt in; a configured tenant must match the verified synthetic tenant.
 if(process.env.VERCEL_GIT_COMMIT_REF!==CONNECT_PREVIEW_BRANCH)return false;
 if(process.env.EA_BRANDED_QR_PREVIEW_TENANT&&process.env.EA_BRANDED_QR_PREVIEW_TENANT!==SYNTHETIC_PORTAL_SLUG)return false;
 return slug===undefined||slug===SYNTHETIC_PORTAL_SLUG;
}
export function previewOrigin(){
 const host=process.env.VERCEL_BRANCH_URL;
 if(!host||!/^[-a-z0-9]+\.vercel\.app$/i.test(host))throw Error('Canonical Preview origin unavailable');
 return 'https://'+host;
}
export function resolvePreviewOrganization(orgId){
 const map=JSON.parse(process.env.EA_FACTORY_PREVIEW_TENANT_MAP_JSON||'{}');
 if(!map||typeof orgId!=='string'||!Object.hasOwn(map,orgId)||map[orgId]!==synthetic)throw Error('Preview mapping unavailable');
 return synthetic;
}
function getPool(){
 if(!qrFeatureEnabled())throw Error('Preview card feature disabled');
 if(pool)return pool;
 const url=new URL(process.env.EA_FACTORY_PREVIEW_DATABASE_URL||'');
 const name=decodeURIComponent(url.username);
 const host=url.hostname;
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.password||url.pathname!=='/postgres'||url.port!=='5432'||url.search||url.hash||host!=='db.'+project+'.supabase.co'||name!=='ea_factory_preview_runtime')throw Error('Unexpected Preview database target');
 const ca=process.env.EA_FACTORY_PREVIEW_DATABASE_CA_PEM;
 if(!ca||!ca.includes('BEGIN CERTIFICATE'))throw Error('Preview CA missing');
 // Do not pass connectionString: URL SSL parameters must never override TLS verification.
 pool=new pg.Pool({host:'aws-1-us-east-2.pooler.supabase.com',port:5432,user:name+'.'+project,password:decodeURIComponent(url.password),database:'postgres',ssl:{ca:[...rootCertificates,ca],rejectUnauthorized:true,servername:'aws-1-us-east-2.pooler.supabase.com'},max:2,connectionTimeoutMillis:8000,idleTimeoutMillis:10000,statement_timeout:5000});
 return pool;
}
const privateSchemas=['ayf_client_private','ayf_delivery_private','ayf_workflow_private'];
async function verifyBoundary(client){
 const {rows}=await client.query(`select session_user as login_role, r.rolsuper, r.rolbypassrls,
 exists(select 1 from pg_namespace n where n.nspname=any($1::text[]) and
 (has_schema_privilege(session_user,n.oid,'USAGE,CREATE') or has_schema_privilege('ea_factory_preview_app',n.oid,'USAGE,CREATE'))) as private_schema,
 exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname=any($1::text[]) and c.relkind in ('r','p','v','m','f') and
 (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('ea_factory_preview_app',c.oid,'SELECT,INSERT,UPDATE,DELETE'))) as private_table
 from pg_roles r where r.rolname=session_user`,[privateSchemas]);
 const v=rows[0];if(!v||v.login_role!=='ea_factory_preview_runtime'||v.rolsuper||v.rolbypassrls||v.private_schema||v.private_table)throw Error('Preview role boundary denied');
}
export async function transaction(work,{rollbackOnly=false}={}){
 const client=await getPool().connect();
 try{await client.query('BEGIN');await verifyBoundary(client);await client.query('SET LOCAL ROLE ea_factory_preview_app');const role=await client.query('SELECT current_user as role');if(role.rows[0]?.role!=='ea_factory_preview_app')throw Error('Unexpected runtime role');
 const result=await work(client);await client.query(rollbackOnly?'ROLLBACK':'COMMIT');return result;
 }catch(e){try{await client.query('ROLLBACK')}catch{}throw e}finally{client.release()}
}
export async function withSignedTransaction(actor,work){
 if(actor.tenantId!==synthetic||!actor.ownerId||actor.ownerId!==actor.ownerId.toLowerCase()||actor.active!==true||actor.admitted!==true)throw Error('Preview actor denied');
 const raw=process.env.EA_FACTORY_PREVIEW_CONTEXT_SECRET;
 if(!raw||!/^[A-Za-z0-9_-]{43,}$/.test(raw))throw Error('Preview signing context unavailable');
 const key=Buffer.from(raw,'base64url');if(key.length<32||key.toString('base64url')!==raw)throw Error('Invalid signing context');
 const exp=String(Math.floor(Date.now()/1000)+120);
 const sig=createHmac('sha256',key).update(['ea_factory_preview:v1',actor.tenantId,actor.ownerId,exp].join('\n')).digest('hex');
 return transaction(async db=>{
 await db.query("select set_config('ea_factory_preview.organization_id',$1,true),set_config('ea_factory_preview.actor_email',$2,true),set_config('ea_factory_preview.context_expires_at',$3,true),set_config('ea_factory_preview.context_signature',$4,true)",[actor.tenantId,actor.ownerId,exp,sig]);
 const ok=await db.query("select ea_factory_preview.context_is_valid() as valid");
 if(ok.rows[0]?.valid!==true)throw Error('Signed context rejected');
 const member=await db.query("select role from ea_factory_preview.memberships where organization_id=$1 and actor_email=$2 and status='active'",[actor.tenantId,actor.ownerId]);
 if(!['staff','manager','admin','owner'].includes(member.rows[0]?.role))throw Error('Preview membership required');
 return work(db);
 });
}

export async function certifyQrPreview(){
 if(!qrFeatureEnabled())throw Error('QR Preview storage configuration unavailable');
 previewOrigin();
 const key=Buffer.from(process.env.EA_FACTORY_PREVIEW_CONTEXT_SECRET||'','base64url');
 if(key.length<32)throw Error('Signing configuration missing');
 const actor='ea-connect-hosted-probe@example.invalid';
 const exp=String(Math.floor(Date.now()/1000)+120);
 const sig=createHmac('sha256',key).update(['ea_factory_preview:v1',synthetic,actor,exp].join('\n')).digest('hex');
 const id=randomUUID();
 const check=(ok,label)=>{if(!ok)throw Error('QR certification: '+label)};
 try{return await transaction(async db=>{
  check((await db.query('select count(*)::int as n from ea_factory_preview.qr_campaigns')).rows[0].n===0,'unsigned isolation');
  await db.query("select set_config('ea_factory_preview.organization_id',$1,true),set_config('ea_factory_preview.actor_email',$2,true),set_config('ea_factory_preview.context_expires_at',$3,true),set_config('ea_factory_preview.context_signature',$4,true)",[synthetic,actor,exp,sig]);
  check((await db.query('select ea_factory_preview.context_is_valid() as valid')).rows[0].valid===true,'signed context');
  await db.query('insert into ea_factory_preview.qr_campaigns(id,organization_id,owner_email,client_name,label,destination) values($1,$2,$3,$4,$5,$6)',[id,synthetic,actor,'Synthetic','QR certification','https://example.invalid/first']);
  const resolve=async()=> (await db.query('select ea_factory_preview.qr_redirect($1::uuid) as dest',[id])).rows[0].dest;
  check(await resolve()==='https://example.invalid/first','first redirect');
  check((await db.query("update ea_factory_preview.qr_campaigns set destination='https://example.invalid/second',revision=revision+1 where id=$1 and revision=1",[id])).rowCount===1,'edit');
  check((await db.query('update ea_factory_preview.qr_campaigns set revision=revision+1 where id=$1 and revision=1',[id])).rowCount===0,'stale revision denied');
  check(await resolve()==='https://example.invalid/second','stable redirect');
  check(Number((await db.query('select scans from ea_factory_preview.qr_campaigns where id=$1',[id])).rows[0].scans)===2,'scan counts');
  await db.query('update ea_factory_preview.qr_campaigns set active=false where id=$1',[id]);
  check(await resolve()===null,'deactivation');
  await db.query("select set_config('ea_factory_preview.context_signature',$1,true)",['0'.repeat(64)]);
  check((await db.query('select count(*)::int as n from ea_factory_preview.qr_campaigns where id=$1',[id])).rows[0].n===0,'forged context denied');
  return {status:'PASS',checks:9,fixture:'rollback-only'};
 },{rollbackOnly:true});}finally{if(pool){const p=pool;pool=undefined;await p.end();}}
}
