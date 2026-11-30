import 'server-only';
import pg from 'pg';
import {createHmac} from 'node:crypto';
import {makeCardRepository} from './repository.mjs';
const project='yhixbqotpdoxiiosvrrs';
const synthetic='org_preview_ea-factory-synthetic';
let pool;
export function cardFeatureEnabled(slug){
 return process.env.VERCEL_ENV==='preview' && process.env.EA_FACTORY_PREVIEW_STORAGE==='1' && process.env.EA_CONNECT_CARD_PREVIEW==='true' && !!process.env.EA_CONNECT_CARD_PREVIEW_TENANT && (slug===undefined||slug===process.env.EA_CONNECT_CARD_PREVIEW_TENANT);
}
export function previewOrigin(){
 const host=process.env.VERCEL_URL;
 if(!host||!/^[-a-z0-9]+\.vercel\.app$/i.test(host))throw Error('Canonical Preview origin unavailable');
 return 'https://'+host;
}
export function resolvePreviewOrganization(orgId){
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
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.password||!(url.pathname==='/postgres')||
 !((host==='db.'+project+'.supabase.co'&&name==='ea_factory_preview_runtime')||(/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)&&name==='ea_factory_preview_runtime.'+project)))throw Error('Unexpected Preview database target');
 const ca=process.env.EA_FACTORY_PREVIEW_DATABASE_CA_PEM;
 if(!ca||!ca.includes('BEGIN CERTIFICATE'))throw Error('Preview CA missing');
 // Do not pass connectionString: URL SSL parameters must never override TLS verification.
 pool=new pg.Pool({host,port:Number(url.port||5432),user:name,password:decodeURIComponent(url.password),database:'postgres',ssl:{ca,rejectUnauthorized:true},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:5000});
 return pool;
}
async function transaction(work){
 const client=await getPool().connect();
 try{await client.query('BEGIN');await client.query('SET LOCAL ROLE ea_factory_preview_app');const role=await client.query('SELECT current_user as role');if(role.rows[0]?.role!=='ea_factory_preview_app')throw Error('Unexpected runtime role');
 const result=await work(client);await client.query('COMMIT');return result;
 }catch(e){try{await client.query('ROLLBACK')}catch{}throw e}finally{client.release()}
}
async function withSignedTransaction(actor,work){
 if(actor.tenantId!==synthetic||!actor.ownerId||actor.ownerId!==actor.ownerId.toLowerCase()||actor.active!==true||actor.admitted!==true)throw Error('Preview actor denied');
 const raw=process.env.EA_FACTORY_PREVIEW_CONTEXT_SECRET;
 if(!raw||!/^[A-Za-z0-9_-]{43}$/.test(raw))throw Error('Preview signing context unavailable');
 const key=Buffer.from(raw,'base64url');if(key.length!==32)throw Error('Invalid signing context');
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
 if(!cardFeatureEnabled())return null;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return null;
 return transaction(async db=>{
 const {rows}=await db.query('select id,name,title,organization,phone,email,website from ea_factory_preview.connect_public_cards where id=$1',[id]);
 const row=rows[0];if(!row)return null;
 const {id:cardId,...fields}=row;
 return {id:cardId,published:{...fields,showPhone:!!fields.phone,showEmail:!!fields.email,showWebsite:!!fields.website}};
 });
}
