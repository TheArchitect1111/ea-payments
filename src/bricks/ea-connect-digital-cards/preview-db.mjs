import {certificationScope} from './certification-scope.mjs';
import pg from 'pg';
import {rootCertificates} from 'node:tls';
import {createHmac,randomUUID} from 'node:crypto';
import {makeCardRepository} from './repository.mjs';
const project='yhixbqotpdoxiiosvrrs';
const synthetic='org_preview_ea-factory-synthetic';
let pool;
export const SYNTHETIC_PORTAL_SLUG='ea-factory-preview-synthetic';
const CONNECT_PREVIEW_BRANCHES=new Set([
 'feature/ea-connect-digital-cards-20261130',
 'ea/factory-preview-cert-20261202',
]);
export function isConnectCardCertificationPreview(){
 return process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='preview'&&
  CONNECT_PREVIEW_BRANCHES.has(process.env.VERCEL_GIT_COMMIT_REF);
}
export function cardFeatureEnabled(slug){
 const scope=certificationScope();
 if(scope)return slug===undefined||scope.acceptsSlug(slug);
 if(!isConnectCardCertificationPreview()||process.env.EA_FACTORY_PREVIEW_STORAGE!=='1'||process.env.EA_CONNECT_CARD_PREVIEW==='false')return false;
 // The established synthetic tenant is the only tenant admitted on either Preview branch.
 if(process.env.EA_CONNECT_CARD_PREVIEW_TENANT&&process.env.EA_CONNECT_CARD_PREVIEW_TENANT!==SYNTHETIC_PORTAL_SLUG)return false;
 return slug===undefined||slug===SYNTHETIC_PORTAL_SLUG;
}
export function previewOrigin(){
 const host=process.env.VERCEL_URL;
 if(!host||!/^[-a-z0-9]+\.vercel\.app$/i.test(host))throw Error('Canonical Preview origin unavailable');
 return 'https://'+host;
}
export function resolvePreviewOrganization(orgId){
 const scope=certificationScope();
 if(scope)return scope.resolve(orgId);
 const map=JSON.parse(process.env.EA_FACTORY_PREVIEW_TENANT_MAP_JSON||'{}');
 if(!map||typeof orgId!=='string'||!Object.hasOwn(map,orgId)||map[orgId]!==synthetic)throw Error('Preview mapping unavailable');
 return synthetic;
}
function getPool(){
 if(!cardFeatureEnabled())throw Error('Preview card feature disabled');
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
async function transaction(work,{rollbackOnly=false}={}){
 const client=await getPool().connect();
 try{await client.query('BEGIN');await verifyBoundary(client);await client.query('SET LOCAL ROLE ea_factory_preview_app');const role=await client.query('SELECT current_user as role');if(role.rows[0]?.role!=='ea_factory_preview_app')throw Error('Unexpected runtime role');
 const result=await work(client);await client.query(rollbackOnly?'ROLLBACK':'COMMIT');return result;
 }catch(e){try{await client.query('ROLLBACK')}catch{}throw e}finally{client.release()}
}
async function withSignedTransaction(actor,work){
 if(!(certificationScope()?.acceptsTenant(actor.tenantId)??(actor.tenantId===synthetic))||!actor.ownerId||actor.ownerId!==actor.ownerId.toLowerCase()||actor.active!==true||actor.admitted!==true)throw Error('Preview actor denied');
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
export const cardRepository=makeCardRepository(withSignedTransaction);
export async function readPublished(id){
 if(certificationScope())return null; // No public lookup in the two-tenant rehearsal.
 if(!cardFeatureEnabled())return null;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return null;
 return transaction(async db=>{
 const {rows}=await db.query('select id,name,title,organization,phone,email,website from ea_factory_preview.connect_public_cards where id=$1',[id]);
 const row=rows[0];if(!row)return null;
 const {id:cardId,...fields}=row;
 return {id:cardId,published:{...fields,showPhone:!!fields.phone,showEmail:!!fields.email,showWebsite:!!fields.website}};
 });
}

/** Build-time, read-only proof of the exact deployed Preview connection boundary.
 * No secrets, personal data, membership changes or card writes are emitted.
 */
export async function probeHostedRuntime(){
 if(!cardFeatureEnabled())return {status:'DISABLED'};
 let stage='tenant-map';
 try{
  resolvePreviewOrganization('recAx7qV1byuYwP05');
  stage='signing-config';
  const raw=process.env.EA_FACTORY_PREVIEW_CONTEXT_SECRET;
  if(!raw||!/^[A-Za-z0-9_-]{43,}$/.test(raw))throw Error('Signing key unavailable');
  const key=Buffer.from(raw,'base64url');
  if(key.length<32||key.toString('base64url')!==raw)throw Error('Signing key invalid');
  const actor='connect-probe-'+randomUUID()+'@example.invalid';
  const exp=String(Math.floor(Date.now()/1000)+120);
  const sig=createHmac('sha256',key).update(['ea_factory_preview:v1',synthetic,actor,exp].join('\n')).digest('hex');
  stage='connection-and-role-boundary';
  return await transaction(async db=>{
   stage='unsigned-isolation';
   const initial=(await db.query("select ea_factory_preview.context_is_valid() as signed, (select count(*)::int from ea_factory_preview.connect_cards) as private_rows, has_table_privilege(current_user,'ea_factory_preview.context_signing_keys','SELECT') as key_readable")).rows[0];
   if(initial.signed||initial.private_rows!==0||initial.key_readable)throw Error('Unsigned isolation failed');
   stage='signed-context';
   await db.query("select set_config('ea_factory_preview.organization_id',$1,true),set_config('ea_factory_preview.actor_email',$2,true),set_config('ea_factory_preview.context_expires_at',$3,true),set_config('ea_factory_preview.context_signature',$4,true)",[synthetic,actor,exp,sig]);
   const signed=(await db.query("select ea_factory_preview.context_is_valid() as signed,(select count(*)::int from ea_factory_preview.connect_cards) as private_rows,(select count(*)::int from ea_factory_preview.memberships) as memberships")).rows[0];
   if(signed.signed!==true||signed.private_rows!==0||signed.memberships!==0)throw Error('Signed nonmember isolation failed');
   stage='public-projection';
   await db.query('select id from ea_factory_preview.connect_public_cards where id=$1',[randomUUID()]);
   stage='forged-context';
   await db.query("select set_config('ea_factory_preview.context_signature',$1,true)",['0'.repeat(64)]);
   if((await db.query('select ea_factory_preview.context_is_valid() as signed')).rows[0].signed!==false)throw Error('Forged signature accepted');
   return {status:'PASS',checks:['pinned TLS and runtime login','AYF boundary','unsigned private access denied','signing key inaccessible','signed context verified','signed nonmember denied','public projection available','forged signature denied']};
  });
 }catch(e){const allowed=new Set(['ENETUNREACH','EHOSTUNREACH','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE','ERR_TLS_CERT_ALTNAME_INVALID','28P01','28000','XX000','42501','3F000','42P01','57014']);return {status:'FAIL',stage,code:allowed.has(e?.code)?e.code:'CHECK_FAILED'};}finally{if(pool){const p=pool;pool=undefined;await p.end()}}
}

/** Hosted fixture test. One transaction, always rolled back; never creates portal users or sends messages. */
export async function probeHostedCardLifecycle(){
 if(!cardFeatureEnabled())return {status:'DISABLED'};
 const fixture='ea-connect-hosted-probe@example.invalid';
 let stage='fixture-membership';
 try{
  const key=Buffer.from(process.env.EA_FACTORY_PREVIEW_CONTEXT_SECRET||'','base64url');
  if(key.length<32)throw Error('Signing configuration missing');
  const actor={tenantId:synthetic,ownerId:fixture,role:'staff',active:true,admitted:true};
  const exp=String(Math.floor(Date.now()/1000)+120);
  const sig=createHmac('sha256',key).update(['ea_factory_preview:v1',synthetic,fixture,exp].join('\n')).digest('hex');
  return await transaction(async db=>{
   await db.query("select set_config('ea_factory_preview.organization_id',$1,true),set_config('ea_factory_preview.actor_email',$2,true),set_config('ea_factory_preview.context_expires_at',$3,true),set_config('ea_factory_preview.context_signature',$4,true)",[synthetic,fixture,exp,sig]);
   const m=await db.query("select role from ea_factory_preview.memberships where organization_id=$1 and actor_email=$2 and status='active'",[synthetic,fixture]);
   if(!m.rows.length)return {status:'NOT_PROVISIONED'};
   if(m.rows[0].role!=='staff')throw Error('Unexpected fixture role');
   const repo=makeCardRepository(async(a,work)=>{if(a.tenantId!==synthetic||a.ownerId!==fixture)throw Error('Fixture mismatch');return work(db)});
   const check=(ok)=>{if(!ok)throw Error('Fixture assertion failed')};
   check(await repo.current(actor)===null);
   const id=randomUUID(), fields={name:'EA Connect Test',title:'Synthetic',organization:'EA Fixture',phone:'+15550123456',email:'card@example.invalid',website:'https://example.invalid',showPhone:false,showEmail:true,showWebsite:false};
   stage='create';let card=await repo.mutate(actor,id,0,'create',fields);check(card.revision===1&&card.published===null);
   check((await db.query('select id from ea_factory_preview.connect_public_cards where id=$1',[id])).rowCount===0);
   stage='publish';card=await repo.mutate(actor,id,1,'publish');check(card.revision===2);
   const publicRow=(await db.query('select name,phone,email,website from ea_factory_preview.connect_public_cards where id=$1',[id])).rows[0];
   check(publicRow?.name===fields.name&&publicRow.phone===''&&publicRow.email===fields.email&&publicRow.website==='');
   stage='edit';card=await repo.mutate(actor,id,2,'save',{...fields,name:'Private Draft Edit'});check(card.revision===3);
   check((await db.query('select name from ea_factory_preview.connect_public_cards where id=$1',[id])).rows[0].name===fields.name);
   stage='stale';let stale=false;try{await repo.mutate(actor,id,2,'save',fields)}catch(e){stale=/revision conflict/i.test(String(e))}check(stale);
   stage='revoke';card=await repo.mutate(actor,id,3,'unpublish');check(card.revision===4&&card.published===null);
   check((await db.query('select id from ea_factory_preview.connect_public_cards where id=$1',[id])).rowCount===0);
   stage='rollback';
   return {status:'PASS',checks:['draft created','draft not public','publish','contact privacy','private revision','stale revision denied','unpublish','public revocation'],retention:'transaction rolled back'};
  },{rollbackOnly:true});
 }catch{return {status:'FAIL',stage}}finally{if(pool){const p=pool;pool=undefined;await p.end()}}
}
