import {createHash} from 'node:crypto';
import {drainPrincipalExecution} from './ea-principal-execution.mjs';
import {evaluatePrincipalSupervision} from './ea-principal-supervision.mjs';
import {runPrincipalNativeBrickAcceptance} from './ea-principal-native-bricks';
import {buildFactoryDeliveryArtifact,FactoryDeliveryAction,buildFactorySolutionSnapshot,FactoryDeliveryArtifact} from './factory-preview-delivery-artifact';
import {MODULE_IDS,CHASSIS_STANDARD_MODULE_IDS} from './modules/registry';

const catalog=[...MODULE_IDS],standard=[...CHASSIS_STANDARD_MODULE_IDS];
type Store=any;
type Context={organizationId:string;actor:{email:string;role?:string}};
/** Orchestrate a scoped, fictional draft to an unpublished delivery. Independent approval is never performed here. */
export async function runPrincipalHandoff(store:Store,projectId:string,context:Context){
 const initial=await store.getProject(projectId,context);
 if(!initial||initial.organizationId!==context.organizationId||initial.projectId!==projectId||initial.status!=='ACTIVE'||initial.state?.synthetic!==true||!initial.state.principalAssembly)throw Error('Scoped active synthetic assembly required');
 const existing=await store.reviewDelivery(projectId,context);
 // Never replace or reinterpret an already published/approved delivery.
 if(existing?.status==='published'||existing?.status==='approved')return {status:'existing-delivery-preserved',releaseAuthorized:false};
 const execution=await drainPrincipalExecution(()=>store.advancePrincipalWork(projectId,context,catalog,standard));
 if(execution?.status!=='configuration-staged-review-required')throw Error('Configuration acceptance incomplete');
 const runtime=await store.applyPrincipalRuntime(projectId,context,catalog,standard,{kind:'activate'});
 if(!runtime?.runtime)throw Error('Runtime activation incomplete');
 const native=await store.applyPrincipalNativeBricks(projectId,context,catalog,standard,runPrincipalNativeBrickAcceptance);
 if(!native?.evidence||!Object.values(native.evidence.checks).every(Boolean)||native.evidence.pending.length)throw Error('Unverified Brick admission');
 const snap=await store.readPrincipalSnapshot(projectId,context);
 const qa=evaluatePrincipalSupervision({project:snap.project,audit:snap.audit,scope:{projectId,organizationId:context.organizationId},catalog,standard});
 if(!qa?.quality.structuralPass||!qa.operations.auditComplete)throw Error('Independent structural checks incomplete');
 const assembly=snap.project.state.principalAssembly;
 const payload=FactoryDeliveryAction.parse({action:'prepare',title:'Fictional solution review package',documents:[{key:'solution-review',title:'Review your fictional solution',body:'The internal website and workspace assembly is ready for independent review.\n\nAssembly reference: '+assembly.requestDigest+'\n\nConfigured capabilities: '+assembly.plan.bricks.join(', ')+'.\n\nThis package is not a release approval. Visual, security and client acceptance remain required.'}]});
 if(payload.action!=='prepare')throw Error('Unexpected delivery action');
 // Existing artifacts remain immutable; old document-only deliveries are not upgraded silently.
 if(existing?.status==='awaiting-approval'){
  const previous=FactoryDeliveryArtifact.parse(JSON.parse(existing.artifact));
  if(previous.projectId!==projectId||previous.report.tenant!==context.organizationId||createHash('sha256').update(existing.artifact).digest('hex')!==existing.sha256)throw Error('Stored delivery identity mismatch');
  if(previous.solution&&previous.solution.assemblyDigest!==assembly.requestDigest)throw Error('Existing delivery binds a different assembly');
  return {status:'awaiting-independent-approval',revision:snap.project.revision,sha256:existing.sha256,releaseAuthorized:false};
 }
 const solution=buildFactorySolutionSnapshot(assembly,context.organizationId,projectId);
 const artifact=buildFactoryDeliveryArtifact(context.organizationId,projectId,payload,solution);
 const sha256=createHash('sha256').update(artifact).digest('hex');
 const delivery=await store.changeDelivery(projectId,context,{action:'prepare',artifact});
 if(delivery?.status!=='awaiting-approval'||delivery.sha256!==sha256||delivery.artifact!==artifact)throw Error('Delivery preparation failed or conflicted');
 return {status:'awaiting-independent-approval',revision:snap.project.revision,sha256,releaseAuthorized:false};
}
