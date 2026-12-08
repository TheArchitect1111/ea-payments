// EA operational execution manager. Registry-defined actions only; no arbitrary shell or release authority.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDevelopment, applyDevelopment, verifyDevelopment } from './agent-manager-development.mjs';
import { validateSourcePort, applySourcePort, verifySourcePort } from './agent-manager-source-port.mjs';

const hash = value => createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const validId = value => typeof value==='string' && /^[a-z][a-z0-9-]{1,63}$/.test(value);
const immutable = Object.freeze;
export const EXECUTION_WORKERS = immutable({
  'ai-development': immutable({department:'factory',args:immutable(['lib/agent-manager-ai-development.mjs']),timeout:240000}),
  'ai-development-qa': immutable({department:'quality',args:immutable(['lib/agent-manager-ai-qa.mjs']),timeout:30000}),
  'source-port': immutable({department:'factory',timeout:120000}),
  'source-port-qa': immutable({department:'quality',timeout:30000}),
  'development': immutable({department:'factory',timeout:30000}),
  'development-qa': immutable({department:'quality',args:immutable(['--test','tests/agent-manager-development-output.test.mjs']),timeout:30000}),
  'framework-audit': immutable({ department:'operations', args:immutable(['scripts/test-agent-framework.mjs']), timeout:30000 }),
  'principal-regression': immutable({ department:'factory', args:immutable(['--test','tests/ea-principal-execution.test.mjs']), timeout:60000 }),
  'independent-qa': immutable({ department:'quality', args:immutable(['--test','tests/ea-principal-supervision.test.mjs','tests/factory-principal-policy.test.mjs']), timeout:60000 }),
});
const reject = message => { throw new Error(message); };
export function validateAssignment(input) {
  if (!input || input.version!==1 || !validId(input.id) || typeof input.objective!=='string' || !input.objective.trim() || input.objective.length>500 || input.scope!=='preview-repository' || !Array.isArray(input.tasks) || input.tasks.length<1 || input.tasks.length>12) reject('Invalid assignment');
  if (Object.keys(input).some(k=>!['version','id','objective','scope','tasks'].includes(k))) reject('Unknown assignment field');
  const tasks = input.tasks.map(t=>{
    if(!t || Object.keys(t).some(k=>!['id','worker','dependsOn','maxAttempts','development','port'].includes(k)) || !validId(t.id) || !Object.hasOwn(EXECUTION_WORKERS,t.worker) || !Array.isArray(t.dependsOn) || t.dependsOn.some(x=>!validId(x)) || new Set(t.dependsOn).size!==t.dependsOn.length || !Number.isInteger(t.maxAttempts) || t.maxAttempts<1 || t.maxAttempts>2) reject('Invalid task');
    if(t.worker==='development'&&!t.development||t.worker!=='development'&&t.development!==undefined)reject('Development work order required only for development worker');
    if(['source-port','source-port-qa'].includes(t.worker)!==Boolean(t.port))reject('Source port work order required for source port workers');
    return {id:t.id,worker:t.worker,dependsOn:[...t.dependsOn],maxAttempts:t.maxAttempts,...(t.worker==='development'?{development:validateDevelopment(t.development)}:{}),...(t.port?{port:validateSourcePort(t.port)}:{})};
  });
  const ids=new Set(tasks.map(t=>t.id));
  if(ids.size!==tasks.length || tasks.some(t=>t.dependsOn.some(d=>!ids.has(d)||d===t.id))) reject('Invalid dependencies');
  const seen=new Set();
  while(seen.size<tasks.length){const ready=tasks.filter(t=>!seen.has(t.id)&&t.dependsOn.every(d=>seen.has(d)));if(!ready.length)reject('Cyclic assignment');for(const t of ready)seen.add(t.id);}
  if(!tasks.some(t=>t.worker==='independent-qa' && tasks.filter(x=>x.id!==t.id).every(x=>t.dependsOn.includes(x.id)))) reject('Independent QA must depend on all other tasks');
  const development=tasks.filter(t=>t.worker==='development');
  if(development.length>1||development.length&&!tasks.some(t=>t.worker==='development-qa'&&t.dependsOn.includes(development[0].id)))reject('Development requires distinct output QA');
  if(tasks.some(t=>t.worker==='development-qa')&&!development.length)reject('No development work to verify');
  const ports=tasks.filter(t=>t.worker==='source-port'),portQa=tasks.filter(t=>t.worker==='source-port-qa');
  if(ports.length>1||ports.length!==portQa.length||ports.length&&(!portQa[0].dependsOn.includes(ports[0].id)||hash(portQa[0].port)!==hash(ports[0].port)))reject('Source integration requires matching independent QA');
  const ai=tasks.filter(t=>t.worker==='ai-development'),aiQa=tasks.filter(t=>t.worker==='ai-development-qa');
  if(ai.length>1||ai.length!==aiQa.length||ai.length&&(!aiQa[0].dependsOn.includes(ai[0].id)||ai[0].maxAttempts!==1))reject('AI development requires separate output QA and one bounded execution');
  if(tasks.reduce((n,t)=>n+t.maxAttempts*EXECUTION_WORKERS[t.worker].timeout,0)>480000) reject('Assignment exceeds eight-minute worker budget');
  return {version:1,id:input.id,objective:input.objective.trim(),scope:input.scope,tasks};
}
export function newState(assignment, sourceCommit) {
  const manifest=validateAssignment(assignment);
  if(typeof sourceCommit!=='string'||!/^[a-f0-9]{40}$/.test(sourceCommit))reject('A pinned source commit is required');
  return {version:1,assignmentId:manifest.id,manifestDigest:hash(manifest),sourceCommit,status:'queued',releaseAuthorized:false,tasks:Object.fromEntries(manifest.tasks.map(t=>[t.id,{status:'queued',attempts:0,evidence:[]}]))};
}
export function validateState(assignment,state,sourceCommit) {
  const expected=newState(assignment,sourceCommit);
  if(!state||state.version!==1||state.assignmentId!==expected.assignmentId||state.manifestDigest!==expected.manifestDigest||state.sourceCommit!==sourceCommit||state.releaseAuthorized!==false||!state.tasks||Object.keys(state.tasks).sort().join()!==Object.keys(expected.tasks).sort().join())reject('Checkpoint scope mismatch');
  for(const task of validateAssignment(assignment).tasks){
    const s=state.tasks[task.id];
    if(!s||!['queued','running','retry','passed','failed'].includes(s.status)||!Number.isInteger(s.attempts)||s.attempts<0||s.attempts>task.maxAttempts||!Array.isArray(s.evidence)||s.evidence.length>s.attempts)reject('Invalid checkpoint task');
    if(s.status==='passed' && (!s.evidence.length||s.evidence.at(-1).passed!==true||!task.dependsOn.every(d=>state.tasks[d].status==='passed')))reject('Unverified completion');
    for(const e of s.evidence)if(typeof e.passed!=='boolean'||typeof e.digest!=='string'||!/^[a-f0-9]{64}$/.test(e.digest)||e.worker!==task.worker||e.sourceCommit!==sourceCommit)reject('Invalid checkpoint evidence');
  }
  return state;
}
export function deriveStatus(manifest,state){
  if(manifest.tasks.every(t=>state.tasks[t.id].status==='passed'))return 'verified';
  if(manifest.tasks.some(t=>['queued','retry'].includes(state.tasks[t.id].status)&&state.tasks[t.id].attempts<t.maxAttempts&&t.dependsOn.every(d=>state.tasks[d].status==='passed')))return 'queued';
  return 'blocked';
}
export function executeWorker(task, sourceCommit, root=process.cwd()){
  const worker=EXECUTION_WORKERS[task.worker];
  if(!worker)reject('Worker denied');
  if(task.worker==='source-port'||task.worker==='source-port-qa'){
    const outputs=(task.worker==='source-port'?applySourcePort:verifySourcePort)(task.port,root);
    return {worker:task.worker,department:worker.department,sourceCommit,passed:true,digest:hash(outputs),outputs};
  }
  if(task.worker==='development'){
    const outputs=applyDevelopment(task.development,root);
    return {worker:task.worker,department:worker.department,sourceCommit,passed:true,digest:hash(outputs),outputs};
  }
  const env={PATH:process.env.PATH||'',HOME:process.env.HOME||'',CI:'true',NODE_ENV:'test',...(task.worker==='ai-development'?{EA_CODER_MODEL_LABEL:process.env.EA_CODER_MODEL_LABEL||''}:{})};
  const r=spawnSync(process.execPath,worker.args,{cwd:root,env,encoding:'utf8',timeout:worker.timeout,maxBuffer:1024*1024,windowsHide:true,shell:false});
  const log=(r.stdout||'')+'\n'+(r.stderr||'');
  // Store a bounded, non-secret summary and content digest, not uncontrolled output.
  const passed=r.status===0&&!r.error;
  return {worker:task.worker,department:worker.department,sourceCommit,passed,exitCode:r.status??null,digest:hash(log),summary:log.split(/\r?\n/).filter(l=>/^# (tests|pass|fail) |^EA Agent Framework checks passed\.$/.test(l)).slice(-8),failure:r.error?'worker-timeout-or-execution-error':passed?null:'worker-nonzero-exit'};
}
export async function advanceAssignment({assignment,state,sourceCommit,save,execute=executeWorker,limit=12}){
  const manifest=validateAssignment(assignment);
  validateState(manifest,state,sourceCommit);
  if(typeof save!=='function'||!Number.isInteger(limit)||limit<1||limit>24)reject('Invalid execution budget');
  // Interrupted tasks consume an attempt; never silently repeat unbounded work.
  for(const task of manifest.tasks){
    const s=state.tasks[task.id];
    if(s.status==='running'){s.status=s.attempts<task.maxAttempts?'retry':'failed';await save(state);}
  }
  for(let count=0;count<limit;count++){
    const task=manifest.tasks.find(t=>['queued','retry'].includes(state.tasks[t.id].status)&&state.tasks[t.id].attempts<t.maxAttempts&&t.dependsOn.every(d=>state.tasks[d].status==='passed'));
    if(!task)break;
    const s=state.tasks[task.id];
    s.status='running';s.attempts++;state.status='running';await save(state);
    let e;
    try{e=await execute(task,sourceCommit);}catch{e={worker:task.worker,sourceCommit,passed:false,digest:hash('worker-exception'),failure:'worker-exception'};}
    if(!e||typeof e.passed!=='boolean'||e.worker!==task.worker||e.sourceCommit!==sourceCommit||!/^[a-f0-9]{64}$/.test(e.digest||''))e={worker:task.worker,sourceCommit,passed:false,digest:hash('invalid-evidence'),failure:'invalid-evidence'};
    s.evidence.push(e);s.status=e.passed?'passed':s.attempts<task.maxAttempts?'retry':'failed';
    state.status=deriveStatus(manifest,state);await save(state);
  }
  state.status=deriveStatus(manifest,state);await save(state);
  return state;
}
export function atomicSave(path,state){
  mkdirSync(dirname(path),{recursive:true});
  const temp=path+'.tmp';
  writeFileSync(temp,JSON.stringify(state,null,2)+'\n',{mode:0o600});
  renameSync(temp,path);
}
async function cli(){
  const [manifestPath,statePath,limitArg='12']=process.argv.slice(2);
  if(!manifestPath||!statePath)reject('Usage: manager manifest.json checkpoint.json [step-budget]');
  const root=process.cwd();
  const git=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',shell:false});
  if(git.status!==0)reject('Pinned checkout required');
  const sourceCommit=git.stdout.trim();
  if(process.env.GITHUB_SHA&&process.env.GITHUB_SHA!==sourceCommit)reject('Checkout is not the hosted assignment commit');
  const assignment=JSON.parse(readFileSync(manifestPath,'utf8'));
  const state=existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):newState(assignment,sourceCommit);
  // Reconstruct the exact bounded development output after runner replacement, checking the persisted evidence.
  for(const task of validateAssignment(assignment).tasks.filter(t=>t.worker==='development'&&state.tasks[t.id]?.status==='passed')){
    validateState(assignment,state,sourceCommit);
    const outputs=applyDevelopment(task.development,root);
    if(hash(outputs)!==state.tasks[task.id].evidence.at(-1).digest)reject('Development checkpoint output mismatch');
    verifyDevelopment(task.development,root);
  }
  for(const task of validateAssignment(assignment).tasks.filter(t=>t.worker==='source-port'&&state.tasks[t.id]?.status==='passed')){
    validateState(assignment,state,sourceCommit);
    const outputs=applySourcePort(task.port,root);
    if(hash(outputs)!==state.tasks[task.id].evidence.at(-1).digest)reject('Source integration checkpoint output mismatch');
  }
  const result=await advanceAssignment({assignment,state,sourceCommit,save:s=>atomicSave(statePath,s),limit:Number(limitArg)});
  console.log(JSON.stringify({assignment:result.assignmentId,sourceCommit,status:result.status,tasks:result.tasks,releaseAuthorized:false},null,2));
  if(result.status==='blocked')process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await cli();
