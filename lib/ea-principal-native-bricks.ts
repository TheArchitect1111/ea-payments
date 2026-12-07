import {createFinalFamily,type FinalFamilyPorts,type FinalKind} from './bricks/final-family-engine';
import {createAssemblyPlan} from './modules/assembly';
import type {BrickTenant} from './bricks/durable';

type ScopedProject={projectId:string;organizationId:string;portalSlug:string;status:string;state:Record<string,any>};
type NativeEvidence={version:1;assemblyDigest:string;scope:'sandbox-native-engine';releaseAuthorized:false;records:Record<string,BrickTenant>;checks:Record<string,boolean>;pending:string[]};
const allowedKinds=new Set<FinalKind>(['amplifi','update-hub']);
const keyOk=/^final-(?:index-)?[a-f0-9]{64}$/;
const copy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;

/** Run the existing FinalFamily engine with an isolated transaction-local data port.
 * The caller persists the entire returned record set atomically in the scoped project.
 * No Airtable, live entitlement, provider or publication calls are possible here.
 */
export async function runPrincipalNativeBrickAcceptance(project:ScopedProject):Promise<NativeEvidence>{
 const a=project.state.principalAssembly;
 if(project.status!=='ACTIVE'||project.state.synthetic!==true||!/^org_preview_[a-z0-9-]+$/.test(project.organizationId)||!/^proj-syn-[a-z0-9-]+$/.test(project.projectId)||!a||a.organizationId!==project.organizationId||a.projectId!==project.projectId||a.releaseAuthorized!==false||!(/^[a-f0-9]{64}$/.test(a.requestDigest)))throw Error('Scoped draft required');
 const plan=createAssemblyPlan(a.plan.bricks);
 if(plan.blocked||!['dashboard','amplifi','update-hub'].every(id=>plan.admitted.includes(id as typeof plan.admitted[number])))throw Error('Certified module admission required');
 const tenant={organizationId:project.organizationId,portalSlug:project.portalSlug};
 const prior=project.state.principalNativeBricks as NativeEvidence|undefined;
 if(prior&&(prior.version!==1||prior.assemblyDigest!==a.requestDigest||prior.releaseAuthorized!==false||prior.scope!=='sandbox-native-engine'||!prior.records||Array.isArray(prior.records)))throw Error('Native acceptance state requires review');
 const records:Record<string,BrickTenant>=prior?copy(prior.records):{};
 const scoped=(t:BrickTenant)=>{if(t.organizationId!==tenant.organizationId||t.portalSlug!==tenant.portalSlug)throw Error('Tenant mismatch');};
 const validateId=(id:string)=>{if(!keyOk.test(id))throw Error('Invalid Brick record identifier');};
 for(const [id,row] of Object.entries(records)){validateId(id);scoped(row);}
 if(Object.keys(records).length>4)throw Error('Unexpected Native Brick records');
 let writes=0;
 const ports:FinalFamilyPorts={
  async admit(t,k){scoped(t);if(!allowedKinds.has(k)||!plan.admitted.includes(k))throw Error('Module admission required');},
  async read<T extends BrickTenant>(t:BrickTenant,id:string){scoped(t);validateId(id);const row=records[id];if(row)scoped(row);return row?copy(row) as T:null;},
  async write<T extends BrickTenant>(t:BrickTenant,id:string,row:T){scoped(t);validateId(id);scoped(row);if(!records[id]&&Object.keys(records).length>=4)throw Error('Record capacity reached');records[id]=copy(row);writes++;return copy(row);}
 };
 const api=createFinalFamily(ports);
 const key='principal-native-acceptance-v1';
 const input={key,title:'Fictional marketing draft',sourceText:'A fictional studio helps businesses plan their next steps.'};
 const draft=await api.generateFinal(tenant,'amplifi',input,'staff');
 if(!['draft','ready'].includes(draft.state))throw Error('Unexpected Amplifi state');
 const countAfterDraft=writes;
 const replay=await api.generateFinal(tenant,'amplifi',input,'staff');
 const draftReplay=draft.id===replay.id&&writes===countAfterDraft;
 // Advance only to review-ready, never publish.
 const ready=await api.transitionFinal(tenant,'amplifi',key,{state:'ready'},'staff');
 const update=await api.saveFinal(tenant,'update-hub',{key,title:'Fictional update',body:'Internal review complete.',visibility:'staff'},'staff');
 if(!['submitted','delivered','responded'].includes(update.state))throw Error('Unexpected Update Hub state');
 if(update.state==='submitted')await api.transitionFinal(tenant,'update-hub',key,{state:'delivered'},'staff');
 const response=await api.transitionFinal(tenant,'update-hub',key,{state:'responded',reply:'Internal test response only.'},'staff');
 const readDraft=await api.readFinal(tenant,'amplifi',key,'staff');
 const readUpdate=await api.readFinal(tenant,'update-hub',key,'staff');
 let crossTenantDenied=false,staffOnlyDenied=false;
 try{await api.readFinal({...tenant,organizationId:'org_preview_other'},'amplifi',key,'staff');}catch{crossTenantDenied=true;}
 try{await api.readFinal(tenant,'update-hub',key,'member');}catch{staffOnlyDenied=true;}
 const drafts=await api.listFinal(tenant,'amplifi','staff');
 const updates=await api.listFinal(tenant,'update-hub','staff');
 const checks={
  certifiedAdmission:!plan.blocked,
  amplifiGeneration:draft.id===ready.id&&draft.body.includes(input.sourceText),
  amplifiReview:readDraft.state==='ready'&&ready.state==='ready',
  updateHubWorkflow:update.id===response.id&&readUpdate.state==='responded'&&readUpdate.reply==='Internal test response only.',
  durablePortReadback:Object.keys(records).length===4&&drafts.length===1&&updates.length===1&&drafts[0].id===readDraft.id&&updates[0].id===readUpdate.id,
  replay:draftReplay,crossTenantDenied,staffOnlyDenied
 };
 if(!Object.values(checks).every(Boolean))throw Error('Native Brick acceptance failed');
 return {version:1,assemblyDigest:a.requestDigest,scope:'sandbox-native-engine',releaseAuthorized:false,records,checks,pending:plan.admitted.filter(id=>!['amplifi','update-hub'].includes(id))};
}
