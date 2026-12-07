// Independent structural QA. Never turns a structural result into release approval.
import { premiumExperienceGate } from './ea-principal-experience-gate.mjs';
import { evaluateSyntheticPreviewDelivery } from './factory-preview-delivery.mjs';

const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const list = value => Array.isArray(value) ? value : [];
const str = value => typeof value === 'string' && value.trim().length > 0;
const sameSet = (a,b) => a.length===new Set(a).size && b.length===new Set(b).size && a.length===b.length && a.every(x=>b.includes(x));
function orderedWork(orders) {
  if (!Array.isArray(orders) || !orders.length) return false;
  const seen=new Set();
  for(const order of orders){
    if(!str(order?.id)||seen.has(order.id)||!Array.isArray(order.dependsOn)||!order.dependsOn.every(id=>seen.has(id)))return false;
    seen.add(order.id);
  }
  return true;
}
function exactWorkGraph(orders, ids) {
  const expected=new Map([['verify-designs',[]],['website',['verify-designs']],['portal',['verify-designs']],...ids.map(id=>['brick-'+id,['portal']]),['quality',['website','portal',...ids.map(id=>'brick-'+id)]]]);
  return orders.length===expected.size&&orders.every(w=>expected.has(w.id)&&sameSet(w.dependsOn,expected.get(w.id)));
}
// A recent monitor receipt is evidence of a health check, not proof of cron provenance or full restore.
export function principalHealthEvidence(health,project,now=Date.now()){
  if(!health||health.organization_id!==project.organizationId||health.project_id!==project.projectId)return null;
  const checkedAt=Date.parse(health.checked_at), age=now-checkedAt;
  const current=Number(health.source_revision)===project.revision&&Number.isFinite(age)&&age>=0&&age<=180000;
  const checksRun=Number(health.checks_run), repairs=Number(health.projection_repairs);
  if(!Number.isSafeInteger(checksRun)||checksRun<1||!Number.isSafeInteger(repairs)||repairs<0||repairs>checksRun)return null;
  const status=['healthy','source-projection-drift','hold','awaiting-runtime','paused'].includes(health.status)?health.status:'hold';
  return {current,status,checkedAt:Number.isFinite(checkedAt)?new Date(checkedAt).toISOString():null,checksRun,repairs,nativeVerified:current&&health.native_verified===true,auditComplete:current&&health.audit_complete===true};
}
export function evaluatePrincipalSupervision({project, audit, scope, catalog, standard, health, now=Date.now()}) {
  if(!project||!scope||project.organizationId!==scope.organizationId||project.projectId!==scope.projectId||project.state?.synthetic!==true) return null;
  const a=project.state.principalAssembly;
  const p=a?.plan;
  const ids=list(p?.bricks);
  const bricks=list(a?.portal?.bricks);
  const requirements=list(p?.requirements);
  const coverage=list(a?.mapping?.coverage);
  const hasAssembly=Boolean(a);
  const mapped=requirements.length>0&&coverage.length===requirements.length&&coverage.every((row,i)=>row?.index===i&&list(row.modules).length>0&&list(row.modules).every(id=>ids.includes(id)));
  const checks={
    assemblyPresent:hasAssembly,
    draftScope:hasAssembly&&a.projectId===project.projectId&&a.organizationId===project.organizationId&&a.status==='assembled-draft-review-required'&&hex(a.requestDigest),
    releaseBoundary:hasAssembly&&a.releaseAuthorized===false&&a.functionalVerification===false&&a.visualFidelityVerified===false,
    distinctDesignDigests:hex(a?.designEvidence?.website?.sha256)&&hex(a?.designEvidence?.portal?.sha256)&&a.designEvidence.website.sha256!==a.designEvidence.portal.sha256,
    websiteStructure:str(a?.website?.compositionSignature)&&list(a?.website?.puckData?.content).length>0&&list(a.website.puckData.content).every(block=>str(block?.type)&&block.type!=='EAFeatures'&&block.props&&typeof block.props==='object'),
    chassisInventory:p?.chassis?.profile==='canonical-portal'&&sameSet(list(p?.chassis?.standardModules),standard)&&standard.every(id=>ids.includes(id))&&ids.every(id=>catalog.includes(id))&&sameSet(ids,bricks.map(b=>b?.id)),
    requirementCoverage:mapped&&Array.isArray(a?.mapping?.missing)&&a.mapping.missing.length===0&&sameSet(list(a?.mapping?.modules),ids),
    workOrderDependencies:orderedWork(p?.workOrders)&&exactWorkGraph(p.workOrders,ids),
  };
  const structuralPass=Object.values(checks).every(Boolean);
  const blockers=Object.entries(checks).filter(([,ok])=>!ok).map(([name])=>name);
  const integrationPending=ids.filter(id=>!standard.includes(id));
  const events=list(audit);
  const revision=project.revision;
  const auditComplete=Number.isInteger(revision)&&revision>0&&events.length===revision&&events.every((e,i)=>e?.projectId===project.projectId&&e.organizationId===project.organizationId&&e.revision===i+1)&&events[0]?.action==='created';
  const moduleCheckpoints=standard.map(id=>{
    const time=Date.parse(project.state?.modules?.[id]?.lastCheckpoint);
    const created=Date.parse(project.createdAt);
    return {id,recorded:Number.isFinite(time)&&Number.isFinite(created)&&time>=created&&time<=now};
  });
  const lifecycle=evaluateSyntheticPreviewDelivery(project,events);
  const monitor=principalHealthEvidence(health,project,now);
  const signals=[];
  if(monitor&&!monitor.current)signals.push({code:'monitor-stale',severity:'hold',owner:'operations',next:'Obtain a current scoped monitor receipt.'});
  if(monitor?.current&&monitor.status!=='healthy')signals.push({code:'monitor-review',severity:'hold',owner:'operations',next:'Review the health monitor findings; do not overwrite authoritative records.'});
  if(project.status!=='ACTIVE')signals.push({code:'project-inactive',severity:'hold',owner:'executive',next:'Respect pause; administrator must authorize resume.'});
  if(!auditComplete)signals.push({code:'audit-gap',severity:'critical',owner:'operations',next:'Investigate durable audit continuity; do not alter or restore data automatically.'});
  if(!hasAssembly)signals.push({code:'assembly-missing',severity:'hold',owner:'factory',next:'Complete authorized image intake.'});
  if(hasAssembly&&!structuralPass)signals.push({code:'draft-rejected',severity:'hold',owner:'factory',next:'Correct draft findings through reviewed replacement; do not overwrite automatically.'});
  if(moduleCheckpoints.some(m=>!m.recorded))signals.push({code:'module-checkpoints-missing',severity:'hold',owner:'factory',next:'Run actual scoped module acceptance tests; checkpoints alone do not certify functionality.'});
  if(integrationPending.length)signals.push({code:'integration-pending',severity:'hold',owner:'factory',next:'Verify requested nonstandard module integration and entitlements.'});
  return {
    version:1,scope:'synthetic-preview',projectId:project.projectId,revision,
    quality:{principal:'quality',structuralPass,checks,blockers,integrationPending,experienceQuality:premiumExperienceGate(),visualFidelity:'not-verified',functionalAcceptance:'not-verified',securityAcceptance:'not-verified',releaseAuthorized:false,verdict:structuralPass?'structural-pass-review-required':'blocked'},
    operations:{principal:'operations',auditComplete,moduleCheckpoints,lifecycleEvidence:lifecycle.checks,backupRestore:'not-verified',scheduler:'not-verified',monitor,signals,repairAuthority:'read-only-recheck'},
    executive:{principal:'executive',decision:'hold-release',assignments:signals.map(s=>({to:s.owner,reason:s.code,next:s.next})),requiresHumanRelease:true},
  };
}
const TRANSIENT_CODES=new Set(['ETIMEDOUT','ECONNRESET','ECONNREFUSED','EAI_AGAIN','40001','40P01','57P01','53300']);
export async function readWithBoundedRecovery(read) {
  let attempts=0;
  while(attempts<2){
    attempts++;
    try{return {ok:true,value:await read(),attempts};}
    catch(error){
      if(!TRANSIENT_CODES.has(error?.code)||attempts===2)return {ok:false,attempts,disposition:TRANSIENT_CODES.has(error?.code)?'retry-exhausted':'escalate'};
    }
  }
  return {ok:false,attempts,disposition:'retry-exhausted'};
}
