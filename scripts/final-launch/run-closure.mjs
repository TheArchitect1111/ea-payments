import {spawnSync,execFileSync} from 'node:child_process';
import {readFileSync,existsSync,appendFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {digest,loadJson,select,execute,save} from '../../lib/ea-principal/closure.mjs';
import {close,tasks} from './closure-scope.mjs';
const {values}=parseArgs({options:{bundle:{type:'string'},'trusted-key':{type:'string'},out:{type:'string'},plan:{type:'boolean'},resume:{type:'boolean'},'prior-source':{type:'string'}}});
import {contractFor} from './release-target.mjs';
const contract=contractFor();
const out=resolve(values.out??('artifacts/'+contract.id));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
const head=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
const runtime=[process.version,process.platform,process.arch,process.env.CI??'local',contract.id];
const fingerprint=file=>digest(readFileSync(file).toString('base64'));
const receipts=out+'/checks.json';
const source=process.env.GITHUB_RUN_ID?'https://github.com/'+process.env.GITHUB_REPOSITORY+'/actions/runs/'+process.env.GITHUB_RUN_ID:'local:'+head;
let changed=null,previous={};
try{
 git('merge-base','--is-ancestor',contract.baseline,head);
 changed=git('diff','--name-only','-z',contract.baseline,head).split('\0').filter(Boolean);
}catch{}
const known=new Set(tasks.flatMap(t=>t.inputs));
const unknown=!changed||changed.some(p=>!known.has(p)&&!['.github/workflows/ea-final-launch-evidence.yml','config/closure/ea-646-snapshot.json','scripts/final-launch/CLOSURE.md'].includes(p));
const signature=digest([tree,runtime,tasks.map(t=>t.inputs.map(fingerprint))]);
if(values.resume&&existsSync(receipts)){
 const old=loadJson(receipts);
 if(old.signature===signature&&old.head===head)previous=old.checks;
}
// The previously verified Actions run covered only these four independent Node fixture jobs.
// Never transfer this source-only optimization to hosted results or an untracked checkout.
const baseline='d9c5eb6a7332d0cbb4e94409e11197f1a3fbe61d';
if(!unknown&&process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='TheArchitect1111/ea-payments'&&
  contract.baseline===baseline&&contract.baselineRun===49324553357&&process.versions.node.split('.')[0]==='24'&&
  process.platform==='linux'&&process.arch==='x64'&&git('status','--porcelain','--untracked-files=no')===''){
 for(const task of select(tasks,{fingerprint,context:runtime})){
  if(!['verifier','connect','browser','sign-in'].includes(task.id)||task.inputs.some(p=>changed.includes(p)))continue;
  if(task.inputs.every(p=>git('rev-parse',baseline+':'+p)===git('hash-object',p))){
   previous[task.id]={key:task.key,status:'PASS',source:'https://github.com/TheArchitect1111/ea-payments/actions/runs/49324553357'};
  }
 }
}
// Source-only CI checkpoint. Provenance comes from the current workflow's
// authenticated GitHub API lookup, not from a local or user-provided bundle.
// Always execute the closure control test, and fail closed on unknown changes.
if(values['prior-source']&&process.env.GITHUB_ACTIONS==='true'&&
 process.env.GITHUB_REPOSITORY==='TheArchitect1111/ea-payments'&&
 process.env.GITHUB_REF==='refs/heads/ea/final-launch-evidence-20261213'&&
 git('status','--porcelain','--untracked-files=no')===''){
 try{
  const dir=resolve(values['prior-source']);
  const sha=readFileSync(dir+'/expected-head','utf8').trim(),run=readFileSync(dir+'/expected-run','utf8').trim();
  if(!/^[a-f0-9]{40}$/.test(sha)||!/^\d+$/.test(run)||sha===head)throw Error('Invalid provenance');
  git('merge-base','--is-ancestor',sha,head);
  const delta=git('diff','--name-only','-z',sha,head).split('\0').filter(Boolean);
  const safeMetadata=new Set(['.github/workflows/ea-final-launch-evidence.yml','config/closure/ea-646-snapshot.json','scripts/final-launch/CLOSURE.md','scripts/final-launch/README.md']);
  if(delta.some(p=>!known.has(p)&&!safeMetadata.has(p)))throw Error('Unclassified change');
  // The exact command-selection implementation is part of the source proof.
  const commandSection=code=>{const start=code.lastIndexOf('\n const cmds='),end=code.lastIndexOf('\nconst report=close(');if(start<0||end<=start)throw Error('Test invocation missing');return code.slice(start,end);};
  if(commandSection(git('show',sha+':scripts/final-launch/run-closure.mjs'))!==commandSection(readFileSync('scripts/final-launch/run-closure.mjs','utf8')))throw Error('Test invocation changed');
  const old=loadJson(dir+'/checks.json');
  if(old.head!==sha||!old.checks||typeof old.checks!=='object')throw Error('Receipt release mismatch');
  const expected=select(tasks,{fingerprint,context:runtime});
  for(const t of expected){
   if(t.id==='closure'||t.inputs.some(p=>delta.includes(p)))continue;
   const row=old.checks[t.id];
   if(row?.status!=='PASS'||row.key!==t.key||!/^https:\/\/github\.com\/TheArchitect1111\/ea-payments\/actions\/runs\/[1-9][0-9]*$/.test(row.source??''))continue;
   if(!t.inputs.every(p=>git('rev-parse',sha+':'+p)===git('hash-object',p)))continue;
   previous[t.id]={key:t.key,status:'PASS',source:row.source,checkpointRun:run};
  }
 }catch(e){const allowed=new Set(['Invalid provenance','Unclassified change','Test invocation missing','Test invocation changed','Receipt release mismatch']);console.log('Prior source checkpoint not eligible: '+(allowed.has(e.message)?e.message:'unavailable or unreadable provenance')+'; executing affected checks.')}
}
const plan=select(tasks,{fingerprint,context:runtime,previous});
const checks=await execute(plan,{previous,checkpoint:checks=>save(receipts,{head,signature,checks}),run:t=>{
 const cmds=t.id==='closure'?[[t.script],['scripts/final-launch/test-release-target.mjs'],['scripts/final-launch/test-run6.mjs']]:t.id==='connect'?[['--check','src/bricks/ea-connect-digital-cards/preview-db.mjs'],[t.script]]:t.id==='browser'?[[t.script],['scripts/final-launch/client-acceptance.mjs','--self-test']]:[[t.script]];
 for(const args of cmds){
  const res=spawnSync(process.execPath,args,{stdio:'inherit',timeout:60000});
  if(res.status!==0)return {status:'FAIL',source};
 }
 return {status:'PASS',source};
}});
const report=close(contract,checks,values.bundle,values['trusted-key']);
Object.assign(report,{issue:contract.issue,runner:{head,tree,source},snapshot:contract.issue===653?null:loadJson('config/closure/ea-646-snapshot.json')});
save(out+'/decision.json',report);
const lines=['# EA '+contract.issue+' | '+report.decision,'','Production authorization remains separate.','',
 'Runner commit `'+head+'`','Hosted target `'+contract.release.commit+'` · `'+contract.release.deployment+'`','',
 '## Run 2 · Source checks','',...Object.entries(checks).map(([k,v])=>'- '+k+' · '+v.status+(v.reused?' · retained':' · executed')),
 '','## Run 4 · Hosted evidence','',report.checks.verified+' of '+report.checks.total+' checks verified in the signed bundle. '+report.cells.remaining+' cells outstanding.',
 report.hold??'Full signed bundle verified.','',...report.exceptions.map(e=>'- '+e.id+' ('+e.items.length+') · '+e.action),
 '','Groups can overlap. Database snapshots, simulations and build checks cannot close hosted cells.',''];
const md=lines.join('\n');
console.log(md);
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
if(!report.sourceChecksPassed)process.exitCode=1;
else if(report.decision==='HOLD'&&!values.plan)process.exitCode=2;
