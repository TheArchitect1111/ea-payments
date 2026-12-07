import { evaluatePrincipalSupervision } from './ea-principal-supervision.mjs';
const tasks=['quality-review','stage-standard-chassis','verify-staged-chassis','operations-audit'];
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const ordered=ids=>[...new Set(ids)].sort();
export function advancePrincipalExecution({project,audit,scope,catalog,standard}) {
  if(!project||project.projectId!==scope?.projectId||project.organizationId!==scope?.organizationId||project.state?.synthetic!==true)return {changed:false,status:'denied'};
  if(project.status!=='ACTIVE')return {changed:false,status:'paused'};
  const a=project.state.principalAssembly;
  if(!hex(a?.requestDigest))return {changed:false,status:'assembly-required'};
  const report=evaluatePrincipalSupervision({project,audit,scope,catalog,standard});
  if(!report)return {changed:false,status:'denied'};
  const prior=project.state.principalExecution;
  if(prior&&(prior.version!==1||prior.assemblyDigest!==a.requestDigest||!Array.isArray(prior.completed)||!prior.completed.every((id,i)=>id===tasks[i])||prior.completed.length>tasks.length))return {changed:false,status:'review-required'};
  const q=prior?JSON.parse(JSON.stringify(prior)):{version:1,assemblyDigest:a.requestDigest,completed:[],status:'queued',releaseAuthorized:false};
  if(q.releaseAuthorized!==false)return {changed:false,status:'review-required'};
  // Every task rechecks current tenant, draft structure and durable audit before doing work.
  if(!report.quality.structuralPass||!report.operations.auditComplete){
    const reason=!report.quality.structuralPass?'quality-blocked':'audit-gap';
    if(q.status===reason)return {changed:false,status:reason,execution:q};
    q.status=reason;
    return {changed:true,status:reason,execution:q};
  }
  const expected=ordered(standard).map(id=>({id,mode:'synthetic-config-only'}));
  const next=tasks[q.completed.length];
  if(!next){
    if(!equal(q.stagedModules,expected)||q.configurationVerified!==true||q.quality?.structuralPass!==true||q.operations?.auditComplete!==true)return {changed:false,status:'review-required'};
    const status='configuration-staged-review-required';
    if(q.status===status)return {changed:false,status,execution:q};
    q.status=status;
    return {changed:true,status,execution:q};
  }
  if(next==='quality-review')q.quality={structuralPass:true,reviewedRevision:project.revision};
  if(next==='stage-standard-chassis'){
    q.stagedModules=expected;
    q.integrationPending=report.quality.integrationPending;
  }
  if(next==='verify-staged-chassis'){
    if(!equal(q.stagedModules,expected))return {changed:false,status:'review-required'};
    q.configurationVerified=true;
  }
  if(next==='operations-audit')q.operations={auditComplete:true,observedRevision:project.revision,backupRestore:'not-verified',scheduler:'not-verified'};
  q.completed.push(next);
  q.status=q.completed.length===tasks.length?'configuration-staged-review-required':'queued';
  return {changed:true,status:q.status,execution:q};
}
export async function drainPrincipalExecution(advance,{limit=4}={}){
  const count=Math.max(1,Math.min(4,Number.isInteger(limit)?limit:4));
  let last;
  for(let i=0;i<count;i++){
    last=await advance();
    if(!last||!last.changed||last.status!=='queued')break;
  }
  return last;
}
