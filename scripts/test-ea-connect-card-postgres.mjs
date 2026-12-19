// Requires a disposable PostgreSQL 17 cluster and the private Factory Preview migration.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {makeCardRepository} from '../src/bricks/ea-connect-digital-cards/repository.mjs';
import {publicCard} from '../src/bricks/ea-connect-digital-cards/core.mjs';
const require=createRequire(import.meta.url);
const Embedded=require(process.env.EA_TEST_EMBEDDED_POSTGRES).default;
const {Client}=require(process.env.EA_TEST_PG);
const password=randomBytes(24).toString('hex');
const key=randomBytes(32),runtimePassword=randomBytes(24).toString('hex');
const dir='/tmp/ea-connect-pg-'+randomUUID();
const pg=new Embedded({databaseDir:dir,user:'postgres',password,port:55439,persistent:false,autoRehydrateSymlinks:true,onLog:()=>{},onError:()=>{}});
const org='org_preview_ea-factory-synthetic',a='fixture@example.invalid',b='second@example.invalid',viewer='viewer@example.invalid';
const actor={tenantId:org,ownerId:a,active:true,admitted:true,role:'admin'};
const fields={name:'Fixture',title:'Owner',organization:'EA',phone:'+15550123456',email:a,website:'https://example.invalid',showPhone:false,showEmail:true,showWebsite:false};
let admin, count=0,started=false;
function check(v,m){assert.ok(v,m);count++}
async function client(user,pw){const c=new Client({host:'127.0.0.1',port:55439,database:'postgres',user,password:pw});await c.connect();return c}
async function scope(c,identity,work,mode='valid'){
 await c.query('begin');try{
 await c.query('set local role ea_factory_preview_app');
 if(identity){let exp=String(Math.floor(Date.now()/1000)+(mode==='expired'?-10:120));let sig=createHmac('sha256',key).update(['ea_factory_preview:v1',identity.tenantId,identity.ownerId,exp].join('\n')).digest('hex');if(mode==='forged')sig='0'.repeat(64);
 await c.query("select set_config('ea_factory_preview.organization_id',$1,true),set_config('ea_factory_preview.actor_email',$2,true),set_config('ea_factory_preview.context_expires_at',$3,true),set_config('ea_factory_preview.context_signature',$4,true)",[identity.tenantId,identity.ownerId,exp,sig]);}
 const result=await work(c);await c.query('commit');return result;
 }catch(e){await c.query('rollback');throw e}
}
async function transaction(identity,work){const c=await client('ea_factory_preview_runtime',runtimePassword);try{return await scope(c,identity,work)}finally{await c.end()}}
async function withRuntime(work){const c=await client('ea_factory_preview_runtime',runtimePassword);try{return await work(c)}finally{await c.end()}}
try{
 await pg.initialise();await pg.start();started=true;admin=await client('postgres',password);
 await admin.query('create role anon nologin; create role authenticated nologin; create role service_role nologin; create schema extensions; create extension pgcrypto with schema extensions; create schema ayf_client_private; revoke all on schema ayf_client_private from public; create table ayf_client_private.secret_fixture(id int); revoke all on ayf_client_private.secret_fixture from public');
 await admin.query(await readFile(process.env.EA_TEST_FACTORY_SQL,'utf8'));
 await admin.query(await readFile(new URL('../docs/sql/ea-connect-preview-cards.sql',import.meta.url),'utf8'));
 await admin.query(await readFile(new URL('../docs/sql/ea-connect-preview-public-projection.sql',import.meta.url),'utf8'));
 await admin.query("alter role ea_factory_preview_runtime password '"+runtimePassword+"'");
 await admin.query('insert into ea_factory_preview.context_signing_keys(secret) values($1)',[key]);
 for(const [email,role] of [[a,'admin'],[b,'staff'],[viewer,'viewer']])await admin.query("insert into ea_factory_preview.memberships(organization_id,actor_email,role,status) values($1,$2,$3,'active')",[org,email,role]);
 check((await admin.query('show server_version_num')).rows[0].server_version_num.startsWith('17'),'Postgres 17');
 const repo=makeCardRepository(transaction);
 const id=randomUUID();
 let card=await repo.mutate(actor,id,0,'create',fields);check(card.revision===1&&card.published===null,'create');
 check((await repo.current(actor)).id===id,'read-back on fresh connection');
 await assert.rejects(repo.mutate(actor,randomUUID(),0,'create',fields));count++;
 await withRuntime(async c=>{await scope(c,null,async db=>{check((await db.query('select * from ea_factory_preview.connect_cards')).rowCount===0,'unsigned read denied');await assert.rejects(db.query('insert into ea_factory_preview.connect_cards(id,organization_id,owner_email,revision,draft) values($1,$2,$3,1,$4)',[randomUUID(),org,a,{}]),{code:'42501'});count++}).catch(e=>{if(e.code!=='25P02')throw e})});
 for(const mode of ['forged','expired'])await withRuntime(c=>scope(c,actor,async db=>check((await db.query('select * from ea_factory_preview.connect_cards')).rowCount===0,mode+' denied'),mode));
 check(await repo.current({...actor,ownerId:b})===null,'other owner private');
 await assert.rejects(repo.mutate({...actor,ownerId:b},id,1,'publish'));count++;
 await assert.rejects(repo.mutate({...actor,ownerId:viewer,role:'staff'},randomUUID(),0,'create',fields));count++;
 await withRuntime(c=>scope(c,null,async db=>{check((await db.query('select * from ea_factory_preview.connect_public_cards')).rowCount===0,'draft not public');check((await db.query("select has_table_privilege(current_user,'ea_factory_preview.context_signing_keys','SELECT') as key,has_schema_privilege(current_user,'ayf_client_private','USAGE') as ayf")).rows[0].key===false,'signing key not readable');check((await db.query("select has_schema_privilege(current_user,'ayf_client_private','USAGE') as allowed")).rows[0].allowed===false,'AYF boundary')}));
 card=await repo.mutate(actor,id,1,'publish');check(card.revision===2,'publish');
 await withRuntime(c=>scope(c,null,async db=>{const row=(await db.query('select * from ea_factory_preview.connect_public_cards where id=$1',[id])).rows[0];check(row.name==='Fixture'&&row.phone===''&&row.email===a&&row.website==='','public projection privacy');check(!('owner_email' in row)&&!('organization_id' in row),'no owner identity');}));
 await assert.rejects(repo.mutate(actor,id,1,'save',fields));count++;
 const raced=await Promise.allSettled([repo.mutate(actor,id,2,'save',{...fields,name:'Draft A'}),repo.mutate(actor,id,2,'save',{...fields,name:'Draft B'})]);
 check(raced.filter(x=>x.status==='fulfilled').length===1,'atomic CAS across connections');
 check((await repo.current(actor)).revision===3,'one revision committed');
 await withRuntime(c=>scope(c,null,async db=>check((await db.query('select name from ea_factory_preview.connect_public_cards where id=$1',[id])).rows[0].name==='Fixture','draft not leaked')));
 await repo.mutate(actor,id,3,'unpublish');
 await withRuntime(c=>scope(c,null,async db=>check((await db.query('select * from ea_factory_preview.connect_public_cards where id=$1',[id])).rowCount===0,'revoked')));
 console.log('PASS: '+count+' real PostgreSQL 17 authorization, lifecycle and concurrency assertions; disposable database only.');
}finally{if(admin)await admin.end();if(started)await pg.stop()}
