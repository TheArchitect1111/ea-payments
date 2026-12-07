// Synthetic functional acceptance adapter. Never invokes shared client/provider systems.
import { evaluatePrincipalSupervision } from './ea-principal-supervision.mjs';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[<>\u0000-\u001f]/.test(v);
const idOk=v=>typeof v==='string'&&/^[a-z0-9-]{1,64}$/.test(v);
const standardIds=['amplifi','dashboard','update-hub'];
function projection(runtime){
  return {draftCount:runtime.drafts.length,updateCount:runtime.updates.length,modules:[...standardIds]};
}
function valid(runtime,digest){
  return runtime?.version===1&&runtime.assemblyDigest===digest&&runtime.releaseAuthorized===false&&
    Array.isArray(runtime.drafts)&&runtime.drafts.length<=20&&Array.isArray(runtime.updates)&&runtime.updates.length<=20&&
    [runtime.drafts,runtime.updates].every(rows=>new Set(rows.map(r=>r?.id)).size===rows.length&&rows.every(r=>idOk(r?.id)&&text(r?.body,500)&&r.status==='internal-draft'));
}
export function runPrincipalRuntime({project,audit,scope,catalog,standard,action}){
  const fail=status=>({changed:false,status});
  if(!project||project.projectId!==scope?.projectId||project.organizationId!==scope?.organizationId||project.state?.synthetic!==true)return fail('denied');
  if(project.status!=='ACTIVE')return fail('paused');
  const a=project.state.principalAssembly,q=project.state.principalExecution;
  if(!a||!q||q.assemblyDigest!==a.requestDigest||q.status!=='configuration-staged-review-required'||q.releaseAuthorized!==false||q.configurationVerified!==true||!same(q.completed,['quality-review','stage-standard-chassis','verify-staged-chassis','operations-audit'])||q.quality?.structuralPass!==true||q.operations?.auditComplete!==true||!same([...standard].sort(),standardIds)||!same(q.stagedModules,standardIds.map(id=>({id,mode:'synthetic-config-only'}))))return fail('execution-required');
  const report=evaluatePrincipalSupervision({project,audit,scope,catalog,standard});
  if(!report?.quality.structuralPass||!report.operations.auditComplete)return fail('quality-or-audit-hold');
  const prior=project.state.principalRuntime;
  if(prior&&!valid(prior,a.requestDigest))return fail('runtime-review-required');
  if(!action||typeof action!=='object'||Array.isArray(action))return fail('invalid-action');
  if(action.kind==='activate'){
    if(Object.keys(action).length!==1)return fail('invalid-action');
    if(prior){
      const expected=projection(prior);
      if(same(prior.projection,expected))return {changed:false,status:'active',runtime:prior};
      return {changed:true,status:'projection-repaired',runtime:{...prior,projection:expected}};
    }
    const runtime={version:1,assemblyDigest:a.requestDigest,releaseAuthorized:false,drafts:[],updates:[],projection:{draftCount:0,updateCount:0,modules:[...standardIds]}};
    return {changed:true,status:'active',runtime};
  }
  if(!prior)return fail('activation-required');
  const runtime=JSON.parse(JSON.stringify(prior));
  if(action.kind==='maintain'){
    if(Object.keys(action).length!==1)return fail('invalid-action');
    const expected=projection(runtime);
    if(same(runtime.projection,expected))return {changed:false,status:'healthy',runtime};
    runtime.projection=expected;
    return {changed:true,status:'projection-repaired',runtime};
  }
  if(action.kind!=='save-draft'&&action.kind!=='save-update')return fail('invalid-action');
  if(Object.keys(action).length!==3||!idOk(action.id)||!text(action.body,500))return fail('invalid-action');
  const rows=action.kind==='save-draft'?runtime.drafts:runtime.updates;
  const existing=rows.find(r=>r.id===action.id);
  if(existing)return existing.body===action.body.trim()?{changed:false,status:'replay',runtime}:fail('id-conflict');
  if(rows.length>=20)return fail('capacity-reached');
  rows.push({id:action.id,body:action.body.trim(),status:'internal-draft'});
  runtime.projection=projection(runtime);
  return {changed:true,status:'saved',runtime};
}
