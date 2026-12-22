import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
let db;
const TENANT='org_preview_ea-factory-synthetic';
const OTHER='org_preview_other';
const A='a'.repeat(64), B='b'.repeat(64), C='c'.repeat(64), R='d'.repeat(32), D='dpl_review123';
const grant={mandateDigest:A,commitment:B,batch:null,deployment:null,revoked:false};
const initial={version:2,updatedAt:'old',launches:[],approvals:[],auditEvents:[]};
async function fresh(){db=new PGlite();
await db.exec(`
 CREATE ROLE ea_factory_preview_runtime LOGIN NOINHERIT;
 CREATE ROLE ea_factory_preview_app NOLOGIN;
 GRANT ea_factory_preview_app TO ea_factory_preview_runtime;
 CREATE SCHEMA ea_factory_preview;
 CREATE TABLE ea_factory_preview.eacp_store (organization_id text primary key,version integer not null,updated_at timestamptz not null,state_json jsonb not null);
 CREATE TABLE ea_factory_preview.memberships (organization_id text,actor_email text,role text,status text);
 -- TEST DOUBLE ONLY for existing signed context check. No service credentials used.
 CREATE FUNCTION ea_factory_preview.context_is_valid() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('fixture.valid',true)='yes' $$;
 GRANT USAGE ON SCHEMA ea_factory_preview TO ea_factory_preview_app;
 GRANT SELECT,UPDATE,INSERT ON ea_factory_preview.eacp_store TO ea_factory_preview_app;
 INSERT INTO ea_factory_preview.memberships VALUES ('${TENANT}','staff@example.invalid','staff','active'), ('${OTHER}','staff@example.invalid','staff','active');
`);
for(const tenant of [TENANT,OTHER])await db.query('INSERT INTO ea_factory_preview.eacp_store VALUES ($1,2,now(),$2)',[tenant,initial]);
await db.exec(fs.readFileSync('guard.review.sql','utf8'));
await db.exec('CREATE TRIGGER factory_preview_authorize_eacp_store_write BEFORE INSERT OR UPDATE ON ea_factory_preview.eacp_store FOR EACH ROW EXECUTE FUNCTION ea_factory_preview.authorize_eacp_store_write()');
}
async function staff(tenant=TENANT,valid=true){if((await db.query('select session_user')).rows[0].session_user==='postgres') await db.exec('SET SESSION AUTHORIZATION ea_factory_preview_runtime; SET ROLE ea_factory_preview_app');await db.query("select set_config('fixture.valid',$1,false),set_config('ea_factory_preview.organization_id',$2,false),set_config('ea_factory_preview.actor_email','staff@example.invalid',false)",[valid?'yes':'no',tenant]);}
async function row(tenant=TENANT){return (await db.query('select * from ea_factory_preview.eacp_store where organization_id=$1',[tenant])).rows[0];}
async function write(change,tenant=TENANT){let r=await row(tenant), x=structuredClone(r.state_json);change(x);x.version=r.version+1;x.updatedAt=new Date().toISOString();await db.query('update ea_factory_preview.eacp_store set version=version+1,updated_at=now(),state_json=$2 where organization_id=$1',[tenant,x]);}
async function deny(label,fn){await assert.rejects(fn,e=>e.code==='42501'||e.code==='22023',label);console.log('PASS',label);}
async function pass(label,fn){await fn();console.log('PASS',label);}
await fresh();
await staff();
await deny('staff cannot create mandate',()=>write(x=>x.closeAutomation={mandateV1:grant}));
await staff(TENANT,false);
await deny('original signed context remains mandatory',()=>write(x=>x.auditEvents.push({test:'ordinary'})));
await db.close();
await fresh();
await deny('owner cannot bundle unrelated mutation into enrollment',()=>write(x=>{x.closeAutomation={mandateV1:grant};x.launches.push({forged:true})}));
await pass('owner exact first enrollment only',()=>write(x=>x.closeAutomation={mandateV1:grant}));
await deny('owner exception cannot overwrite enrolled mandate',()=>write(x=>x.closeAutomation.mandateV1.commitment='e'.repeat(64)));
await staff();
await pass('ordinary authorized EACP write preserved',()=>write(x=>x.auditEvents.push({test:'ordinary'})));
await deny('runtime cannot replace mandate digest',()=>write(x=>x.closeAutomation.mandateV1.mandateDigest='e'.repeat(64)));
await deny('runtime cannot remove entire authority',()=>write(x=>delete x.closeAutomation));
await pass('first batch and deployment lock',()=>write(x=>{let q=x.closeAutomation;q.mandateV1.batch=C;q.mandateV1.deployment=D;q['batch-'+C]={batch:C,revoked:false};q['request-'+R]={batch:C,deployment:D,revoked:false,sessions:{},id:'binding'};}));
await deny('cannot redirect to second deployment',()=>write(x=>x.closeAutomation.mandateV1.deployment='dpl_other'));
await deny('cannot remove request record',()=>write(x=>delete x.closeAutomation['request-'+R]));
await pass('reservation and exact session binding progress',()=>write(x=>{let r=x.closeAutomation['request-'+R];r.bindingStartedAt=42;r.sessions.deposit='cs_test_existing'}));
await deny('cannot overwrite checkout binding',()=>write(x=>x.closeAutomation['request-'+R].sessions.deposit='cs_test_replacement'));
await deny('cannot erase reservation',()=>write(x=>delete x.closeAutomation['request-'+R].bindingStartedAt));
await pass('durable settlement receipt can be added',()=>write(x=>{x.closeAutomation['request-'+R].receipt={sessionId:'cs_test_existing',receiptId:'one'}}));
await deny('cannot overwrite durable receipt',()=>write(x=>x.closeAutomation['request-'+R].receipt.receiptId='two'));
await pass('batch and mandate revocation persists',()=>write(x=>{let q=x.closeAutomation;q.mandateV1.revoked=true;q['batch-'+C]={batch:C,revoked:true,at:42,operatorHash:A}}));
await deny('cannot undo revocation',()=>write(x=>x.closeAutomation.mandateV1.revoked=false));
await deny('revoked request cannot advance',()=>write(x=>x.closeAutomation['request-'+R].projectId='project'));
await deny('revoked mandate cannot add a second request',()=>write(x=>x.closeAutomation['request-'+'e'.repeat(32)]={batch:C,deployment:D,revoked:false,sessions:{}}));
await staff(OTHER);
await pass('separate tenant ordinary signed context path unchanged',()=>write(x=>x.auditEvents.push({test:'other'}),OTHER));
await deny('cross-tenant signed context denied',()=>write(x=>x.auditEvents.push({test:'cross'}),TENANT));
await staff();
assert.equal((await row()).state_json.closeAutomation.mandateV1.revoked,true);
assert.equal((await row()).state_json.closeAutomation['request-'+R].receipt.receiptId,'one');
console.log('ALL 22 fixture checks completed; no hosted database mutation.');
await db.close();
