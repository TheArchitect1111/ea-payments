// Exercise the existing People certification with a disposable PostgreSQL/PostgREST
// pair. No hosted provider credentials, external account sessions, or production writes.
import assert from 'node:assert/strict';
import {randomBytes,createHmac} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createServer,request} from 'node:http';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
assert(process.env.GITHUB_ACTIONS==='true'&&!process.env.VERCEL_ENV&&!process.env.PEOPLE_SUPABASE_URL&&!process.env.PEOPLE_SUPABASE_KEY);
const output='artifacts/run1-people';mkdirSync(output,{recursive:true});
const receipt={scope:'disposable-local-postgres-postgrest',source:process.env.GITHUB_SHA,status:'BLOCKED',productionAuthorized:false,hostedAcceptance:false};
const save=()=>writeFileSync(output+'/receipt.json',JSON.stringify(receipt,null,2));save();
const db='postgresql://postgres:ea_local_disposable@127.0.0.1:5432/postgres';
const secret=randomBytes(48).toString('hex');
const authPass=randomBytes(24).toString('hex');
const sign=(role)=>{const now=Math.floor(Date.now()/1000),h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),p=Buffer.from(JSON.stringify({role,iat:now-30,exp:now+3600})).toString('base64url');return h+'.'+p+'.'+createHmac('sha256',secret).update(h+'.'+p).digest('base64url')};
const appKey=sign('people_app'),serviceKey=sign('service_role');
const run=(cmd,args,opts={})=>{const r=spawnSync(cmd,args,{encoding:'utf8',timeout:180000,...opts});if(r.status!==0){throw Error('Local command failed: '+cmd+' (exit '+r.status+') '+(r.stderr??'').slice(0,1500).replaceAll(secret,'[redacted]').replaceAll(authPass,'[redacted]'))}return r.stdout??'';};
const psql=(sql)=>run('psql',[db,'-X','-v','ON_ERROR_STOP=1','-At','-c',sql]);
let proxy,phase='migrate';
try{
 psql("CREATE ROLE authenticator NOINHERIT LOGIN PASSWORD '"+authPass+"'; CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN; GRANT anon, authenticated, service_role TO authenticator;");
 for(const file of ['007_people_phase2c_schema.sql','008_people_phase2c_postgrest_wiring.sql','009_people_upsert_relationship.sql','010_people_get_person.sql']){
  run('psql',[db,'-X','-v','ON_ERROR_STOP=1','-f','supabase/migrations/'+file]);
 }
 assert.equal(psql("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='people' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity").trim(),'15');
 assert.equal(psql("SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname='people_app'").trim(),'f');
 receipt.migrations=4;receipt.forceRlsTables=15;save();
 phase='local-postgrest';
 run('docker',['run','-d','--rm','--name','ea-run1-people-rest','--network','host','-e','PGRST_DB_URI=postgresql://authenticator:'+authPass+'@127.0.0.1:5432/postgres','-e','PGRST_DB_SCHEMAS=people','-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_DB_PRE_REQUEST=people.pre_request','-e','PGRST_JWT_SECRET='+secret,'-e','PGRST_SERVER_HOST=127.0.0.1','-e','PGRST_SERVER_PORT=3000','postgrest/postgrest:v12.2.12']);
 // The real application uses the Supabase /rest/v1 prefix. A local-only proxy
 // strips that prefix; it does not change authorization, roles or tenant headers.
 proxy=createServer((req,res)=>{
  if(!req.url?.startsWith('/rest/v1/')){res.writeHead(404);res.end();return}
  const upstream=request({hostname:'127.0.0.1',port:3000,path:req.url.slice(8),method:req.method,headers:{...req.headers,host:'127.0.0.1:3000'}},u=>{res.writeHead(u.statusCode??502,u.headers);u.pipe(res)});
  upstream.on('error',()=>{res.writeHead(503);res.end()});req.pipe(upstream);
 });
 await new Promise((resolve,reject)=>{proxy.on('error',reject);proxy.listen(54321,'127.0.0.1',resolve)});
 let ready=false;
 for(let i=0;i<30;i++){try{const r=await fetch('http://127.0.0.1:54321/rest/v1/persons?select=person_key&limit=1',{headers:{Authorization:'Bearer '+appKey,'Accept-Profile':'people','X-People-Organization-Id':'run1-local-probe'}});if(r.ok){ready=true;break}}catch{}await delay(1000)}
 assert(ready,'Disposable PostgREST did not become ready');receipt.providerReady=true;save();
 phase='existing-runtime-certification';
 const env={...process.env,PEOPLE_CERT_ISOLATED:'1',PEOPLE_SUPABASE_URL:'http://127.0.0.1:54321',PEOPLE_SUPABASE_API_KEY:'local-disposable-gateway',PEOPLE_SUPABASE_KEY:appKey,PEOPLE_CERT_SERVICE_ROLE_KEY:serviceKey,PEOPLE_DATABASE_URL:db,UNIVERSAL_PEOPLE_PERSIST:'1',PEOPLE_ADVP1_PROCESSES:'12'};
 delete env.UNIVERSAL_PEOPLE;delete env.PEOPLE_SUPABASE_JWT_SECRET;delete env.SUPABASE_URL;delete env.PEOPLE_CERT_MEMORY;
 // Spawn asynchronously so the loopback proxy remains available during tests.
 const {spawn}=await import('node:child_process');
 const child=spawn(process.execPath,['--import','tsx','scripts/runtime-cert-people-phase2c.mts'],{env,stdio:['ignore','pipe','pipe']});
 let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
 const code=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve)});
 const clean=logs.replaceAll(appKey,'[redacted]').replaceAll(serviceKey,'[redacted]').replaceAll(secret,'[redacted]').replaceAll(authPass,'[redacted]').replaceAll(db,'[local-db]');
 writeFileSync(output+'/runtime.log',clean);console.log(clean);
 const result=JSON.parse(readFileSync('docs/audits/runtime-evidence-people-phase2c/runtime-cert-latest.json','utf8'));
 delete result.envRedacted;
 writeFileSync(output+'/runtime.json',JSON.stringify(result,null,2));
 receipt.runtime={verdict:result.verdict,passed:result.passed,failed:result.failed,skipped:result.skipped,missingRequired:result.missingRequired};
 assert.equal(code,0);assert.equal(result.verdict,'CERTIFIED');assert.equal(result.passed,16);assert.equal(result.failed,0);assert.equal(result.skipped,0);
 receipt.status='PASS';save();
 console.log(JSON.stringify(receipt));
}catch(e){receipt.phase=phase;receipt.reason=e instanceof Error?e.message:'Unknown';save();console.error('People local verification failed at '+phase+': '+receipt.reason);process.exitCode=2;}
finally{await new Promise(r=>proxy?proxy.close(r):r());spawnSync('docker',['rm','-f','ea-run1-people-rest'],{stdio:'ignore'});}
