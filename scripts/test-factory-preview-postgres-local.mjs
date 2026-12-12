// Only a new local cluster. No service connection strings, inherited PG settings or tenant data.
import {spawnSync,spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,unlinkSync,rmSync,readdirSync} from 'node:fs';
import {randomUUID,randomInt,createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
process.env.LC_MESSAGES = 'C';
const dir=mkdtempSync(join(tmpdir(),'ea-local-pg-')), db=join(dir,'data'), pw=join(dir,'init');
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PG/i.test(k)));
const opts={env,encoding:'utf8',windowsHide:true,timeout:45000};
const port=String(randomInt(51000,61000));
const pass=randomUUID();
let running=false;
function run(cmd,args){
 const r=spawnSync(cmd,args,opts);
 if(r.status!==0)throw Error(cmd+' failed '+r.status+' '+String(r.stderr??'').slice(-500));
}
const read=p=>readFileSync(p,'utf8').replaceAll('\r','');
const migration=n=>read('supabase/preview/'+readdirSync('supabase/preview').find(f=>f.startsWith(n+'_')));
let count=0;
const passed = label => { count++; console.log('CHECK '+count+' PASS '+label); };
async function sql(input,expected){
 const proc=spawn('psql',['-X','-h','127.0.0.1','-p',port,'-U','postgres','-d','postgres','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose'],{...opts,env:{...env,PGPASSWORD:pass}});
 let out='',err='';
 proc.stdout.on('data',d=>out+=d);proc.stderr.on('data',d=>err+=d);
 proc.stdin.end(input+'\n');
 const code=await new Promise(resolve=>proc.on('close',resolve));
 if(expected){assert.equal(code,3);assert.ok(err.includes(expected),err.match(/[0-9A-Z]{5}/g)?.join());passed('SQLSTATE '+expected);return 'denied'}
 if(code!==0)throw Error('SQL failure '+err.slice(-1000));
 return out.trim()
}
function check(v,w){assert.equal(v,w);passed('assertion matched')}
try{
 writeFileSync(pw,pass+'\n',{flag:'wx',mode:0o600});
 run('initdb',['-D',db,'-U','postgres','-A','scram-sha-256','--pwfile='+pw,'--no-locale','--no-sync','-E','UTF8']);
 unlinkSync(pw);
 // Never use a shared system Unix socket directory or an existing cluster.
 const log=join(dir,'postgres.log');
 try {
   run('pg_ctl',['-D',db,'-l',log,'-o','-h 127.0.0.1 -p '+port+" -c unix_socket_directories=''",'-t','20','-w','start']);
   running=true;
 } catch (error) {
   const status=spawnSync('pg_ctl',['-D',db,'status'],opts);
   running=status.status===0;
   try { console.error(readFileSync(log,'utf8').slice(-3000)); } catch {}
   throw error;
 }
 // Apply every applicable Factory schema migration verbatim to an empty local cluster.
 const chain=['supabase/migrations/20261128140631_ea_factory_preview.sql',
  'supabase/migrations/20261202153000_eacp_preview_store.sql',
  'supabase/migrations/20261202160000_factory_preview_website_pages.sql',
  ...readdirSync('supabase/preview').filter(f=>/^0(?:17|18|19|20|21|22|23|24)_.*\.sql$/.test(f)).sort().map(f=>'supabase/preview/'+f)];
 assert.equal(chain.length,11);
 await sql('create schema extensions;create extension pgcrypto schema extensions;create role anon;create role authenticated;create role service_role;');
 for(const file of chain){
   const migrationSql=readFileSync(file,'utf8');
   await sql(migrationSql);
   console.log('MIGRATION PASS '+file+' sha256='+createHash('sha256').update(migrationSql).digest('hex'));
 }
 await sql(`set search_path=ea_factory_preview,public;
 insert into context_signing_keys(singleton,secret) values(true,extensions.gen_random_bytes(32));
 insert into memberships(organization_id,actor_email,status,role) values('org_preview_aa','a@example.invalid','active','preparer'),('org_preview_aa','b@example.invalid','active','admin');
 create function synthetic_context(actor text) returns void language plpgsql as $$
 declare expiry text:=(floor(extract(epoch from clock_timestamp()))+120)::text;
 begin
 perform set_config('ea_factory_preview.organization_id','org_preview_aa',true);
 perform set_config('ea_factory_preview.actor_email',actor,true);
 perform set_config('ea_factory_preview.context_expires_at',expiry,true);
 perform set_config('ea_factory_preview.context_signature',encode(extensions.hmac(convert_to('ea_factory_preview:v1'||chr(10)||'org_preview_aa'||chr(10)||actor||chr(10)||expiry,'UTF8'),(select secret from context_signing_keys),'sha256'),'hex'),true);
 end;$$;
 revoke all on function synthetic_context(text) from public,anon,authenticated,service_role,ea_factory_preview_app,ea_factory_preview_runtime;
 begin;select synthetic_context('b@example.invalid');
 insert into projects(organization_id,project_id,portal_slug,status) select 'org_preview_aa','proj-syn-fixture-'||x::text,'fixture-aa','ACTIVE' from generate_series(1,9)x;commit;`);
 const start=(actor='a')=>`begin;set search_path=ea_factory_preview,public;select synthetic_context('${actor}@example.invalid'); set local role ea_factory_preview_app;`;
 const call=(id,project=id,exp=60,org='aa',artifact='{}')=>`prepare_workload('org_preview_${org}',repeat('${id}',64),floor(extract(epoch from clock_timestamp()))::bigint+${exp},'proj-syn-fixture-${project}','${artifact}')`;
 const prep=(...a)=>start()+'select '+call(...a)+"->>'freshPreparation';commit;";
 for(const fn of ['change_delivery','change_delivery_internal']){
   await sql(start()+`select ${fn}('org_preview_aa','proj-syn-fixture-1','prepare','{}',null);commit;`, '42501');
 }
 const race=await Promise.allSettled([sql(prep(1)),sql(prep(1))]);
 check(race.filter(x=>x.value==='true').length,1);
 check(race.filter(x=>String(x.reason).includes('42501')).length,1);
 await sql(prep(1), '42501');
 check(await sql(prep(2,1)),'false');
 check(await sql(start()+'select '+call(3,1,60,'aa','other')+"->>'error';commit;"),'artifact-conflict');
 check(await sql(prep(3)),'true');
 await sql(start()+'select '+call(4)+';select 1/0;commit;', '22012');
 check(await sql(prep(4)),'true');
 for(const a of [[5,5,-1],[5,5,301],[5,5,60,'bb']])await sql(prep(...a),'42501');
 await sql(start('b')+'select '+call(5)+';', '42501');
 await sql(start()+'select * from workload_receipts;', '42501');
 await sql(start()+"select consume_workload_receipt('org_preview_aa',repeat('9',64),floor(extract(epoch from clock_timestamp()))::bigint+60);",'42501');
 await sql(start()+'select * from context_signing_keys;','42501');
 await sql("update ea_factory_preview.memberships set status='inactive' where role='preparer';");
 await sql(prep(5),'42501');
 await sql("update ea_factory_preview.memberships set status='active' where role='preparer';");
 const hold=sql("begin;select project_id from ea_factory_preview.projects where project_id='proj-syn-fixture-5' for update;select pg_sleep(5);commit;");
 let locked=false;
 for(let i=0;i<30;i++){if(await sql("select count(*) from pg_stat_activity where wait_event='PgSleep';")==='1'){locked=true;break}}
 check(locked,true);
 const waiting=sql(prep(5,5,2),'42501');
 let observedWait=false;
 for(let i=0;i<20;i++){
   if(await sql("select count(*) from pg_stat_activity where wait_event_type='Lock';")==='1'){observedWait=true;break}
 }
 await Promise.all([waiting,hold]);
 check(observedWait,true);
 check(await sql(prep(5)),'true');
 const approve=actor=>start(actor)+`select change_delivery('org_preview_aa','proj-syn-fixture-6','approve',null,'${createHash('sha256').update('{}').digest('hex')}')`;
 await sql("update ea_factory_preview.memberships set role='admin' where role='preparer';");
 await sql(start()+"select change_delivery('org_preview_aa','proj-syn-fixture-6','prepare','{}',null);commit;");
 check(await sql(approve('a')+"->>'error';commit;"),'independent-approval-required');
 check(await sql(approve('b')+"->>'status';commit;"),'approved');
 await sql("update ea_factory_preview.memberships set role='owner' where actor_email='b@example.invalid';");
 check(await sql(start('b')+"select change_delivery('org_preview_aa','proj-syn-fixture-7','prepare','{}',null)->>'artifact';commit;"),'{}');
 assert.equal(count,25);
 console.log('PostgreSQL local checks passed '+count)
}finally{
 if(running)run('pg_ctl',['-D',db,'-m','fast','-w','stop']);
 if(dir.startsWith(join(tmpdir(),'ea-local-pg-')))rmSync(dir,{recursive:true,force:true});
}
