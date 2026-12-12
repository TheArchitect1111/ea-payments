import {createHash} from 'node:crypto';
import {generateReleaseWelcomeKits} from '@/lib/client-delivery/release-welcome-kit.mjs';
import {z} from 'zod';
import {getOrganizationById,findOrganizationByPortalSlug} from '@/lib/organizations';
import {findMembership} from '@/lib/memberships';
import {getClientByRecordId} from '@/lib/airtable';
import {type FactoryProject,verifyFactoryProjectDurable} from '@/lib/factory-project-store';
import {readDurableProductionEACPStore} from '@/lib/eacp-store';
import {getControlPlaneReleaseState,registerFactoryWiredControlPlane} from '@/lib/control-plane-bridge';
import {loadStudioRecordStrict,saveStudioRecordStrict} from '@/lib/creative-studio/persistence';
import {withFactoryProjectClaim} from '@/lib/factory-project-claim';
import {requireClientFactoryAssembly} from '@/lib/modules/client-factory-assembly';
import {ensureTenantFoundation} from '@/lib/tenant-foundation';
import {loadTenantInstall} from '@/lib/modules/tenant-install';
import {listEntitlementsForOrg,activeModuleIdsFromEntitlements} from '@/lib/entitlements';
import {requireModuleProviders} from '@/lib/bricks/module-install';
import {buildDefaultMemberHome,savePortalMemberHome,getPortalMemberHome,type PortalMemberHome} from '@/lib/portal-member-home';
import {publicPortalLoginUrl,publicPortalUrl} from '@/lib/ctp-portal-host';
import {persistFactoryFulfillment} from '@/lib/factory-fulfillment';
import {isSiteQuarantined} from '@/lib/site-quarantine';
import {findPrincipalPublishedSiteStrict,publishWebsiteThroughDirectorGate,preparePrincipalWebsitePublication} from '@/lib/website-publish-gate';
import {buildFactorySolutionSnapshot} from '@/lib/factory-preview-delivery-artifact';
import {assemblePrincipalFromImages} from '@/lib/ea-principal-image-assembly';
import {readPrincipalImage} from '@/lib/factory-principal-vision.mjs';
import {resolvePrincipalGateway,analyzePrincipalGateway} from '@/lib/factory-principal-gateway.mjs';
import {getAIGatewayConfig} from '@/lib/ai/config';
import {resolveVisionCriticProvider,critiqueScreenshotWithConfiguredProvider} from '@/lib/experience-creation/vision-critic-provider';
import {livePrincipalEnabled,PrincipalLiveScope,liveRecordId,liveDigest,createLiveRecord,checkedLiveRecord,approveLiveRecord,canReleaseLiveRecord,verifyLiveInstallation,buildLivePrincipalWebsite,livePageId,type LiveRecord,type LiveScope} from '@/lib/ea-principal-live-policy';

const norm=(s:string)=>s.trim().toLowerCase();
const fail=(message:string)=>{throw Error(message)};
export async function resolveLivePrincipalContext(input:{organizationId:string;projectId:string},email:string){
 if(!livePrincipalEnabled())fail('Live principal disabled');
 if(!/^rec[A-Za-z0-9]{3,}$/.test(input.organizationId)||!email||!/^[-A-Za-z0-9]{3,96}$/.test(input.projectId)||/^proj-syn-|^synthetic-|^preview-/i.test(input.projectId))fail('Invalid live project scope');
 const org=await getOrganizationById(input.organizationId,{fresh:true});
 if(!org||org.status!=='Active'||org.id!==input.organizationId||!org.portalSlug||!org.clientRecordId)throw Error('Active onboarded organization required');
 const actor=norm(email),membership=await findMembership(actor,org.id);
 if(!membership||membership.organizationId!==org.id||norm(membership.userEmail)!==actor||membership.status!=='active'||!['admin','owner'].includes(membership.role))fail('Active tenant administrator required');
 const [client,bySlug,project]=await Promise.all([getClientByRecordId(org.clientRecordId),findOrganizationByPortalSlug(org.portalSlug,{fresh:true}),loadStudioRecordStrict<FactoryProject>('media','factory-project-'+input.projectId,'ea-factory')]);
 if(!client||client.id!==org.clientRecordId||client.portalAccessStatus!=='Active'||client.portalSlug!==org.portalSlug||bySlug?.id!==org.id)throw Error('Active client portal binding required');
 const member=await findMembership(client.email,org.id);
 if(!member||member.organizationId!==org.id||member.status!=='active'||norm(member.userEmail)!==norm(client.email))fail('Client membership not active');
 if(!project||project.id!==input.projectId||!project.launchId||!['UNDER_REVIEW','COMPLETE','QA','PUBLISHED','PUBLISHING'].includes(project.pipelineStatus))throw Error('Durable reviewed Factory project required');
 const names=[org.name,client.clientName,client.organization??''].map(norm);
 if(!names.includes(norm(project.client))||project.fulfillment?.portal.organizationId&&project.fulfillment.portal.organizationId!==org.id)fail('Project client binding mismatch');
 const launch=(await readDurableProductionEACPStore()).launches.find(l=>l.id===project.launchId);
 if(!launch||launch.id!==project.launchId||norm(launch.client)!==norm(project.client)||launch.approvalRecord.status!=='approved'||!['approved','building','ready-for-deployment','deployed'].includes(launch.status))fail('Approved launch required');
 const scope=PrincipalLiveScope.parse({organizationId:org.id,projectId:project.id,portalSlug:org.portalSlug,clientRecordId:client.id,launchId:project.launchId});
 if(isSiteQuarantined(scope.portalSlug))fail('Site is quarantined');
 return {scope,actor,project,org,client};
}
type Context=Awaited<ReturnType<typeof resolveLivePrincipalContext>>;
async function read(c:Context){
 const raw=await loadStudioRecordStrict<LiveRecord>('media',liveRecordId(c.scope),c.scope.organizationId);
 return raw?checkedLiveRecord(raw,c.scope):null;
}
async function save(c:Context,r:LiveRecord,expected:LiveRecord|null){
 const value=checkedLiveRecord(r,c.scope);
 await saveStudioRecordStrict({recordType:'media',id:liveRecordId(c.scope),organizationId:c.scope.organizationId,title:'Reviewed Principal solution',payload:value,expected});
 const actual=await read(c);
 if(!actual||liveDigest(actual)!==liveDigest(value))fail('Review storage readback mismatch');
 return value;
}
const same=(a:readonly string[],b:readonly string[])=>liveDigest([...a].sort())===liveDigest([...b].sort());
async function preflight(c:Context,solution:LiveRecord['payload']['solution']){
 const plan=requireClientFactoryAssembly({packagePurchased:c.client.packagePurchased,commerceOfferId:c.client.commerceOfferId,requestedModuleIds:solution.portal.modules.map(m=>m.id)});
 await requireModuleProviders(plan.admitted,{});
 const prior=await loadTenantInstall(c.scope.organizationId),ent=await listEntitlementsForOrg(c.scope.organizationId);
 const installation=verifyLiveInstallation(plan.admitted,prior,c.scope.portalSlug,[...activeModuleIdsFromEntitlements(ent)],ent.filter(x=>x.source==='package'&&(x.status==='active'||x.status==='trial')).map(x=>x.moduleId));
 return {plan,installation};
}
const websiteInput=(c:Context,r:LiveRecord)=>({portalSlug:c.scope.portalSlug,organizationId:c.scope.organizationId,businessName:r.payload.solution.website.brand,organizationName:c.org.name,headline:r.payload.solution.website.headline,tagline:r.payload.solution.website.description,primaryColor:r.payload.solution.website.primaryColor,accentColor:r.payload.solution.website.accentColor,industry:c.project.industry,aboutBody:r.payload.solution.website.presentation.sections.find(s=>s.kind==='about')?.body||r.payload.solution.website.description,mission:c.project.goal,member:{purpose:r.payload.solution.portal.description,whatNext:'Open your workspace to access your next steps.'},force:false,principalRelease:{scope:c.scope,solution:r.payload.solution,websiteDigest:r.payload.websiteDigest,pageId:livePageId(r.payload)}});
async function result(c:Context,r:LiveRecord|null){
 if(!r)return null;
 const prepared=preparePrincipalWebsitePublication(websiteInput(c,r));
 return {record:r,website:prepared.puckData,director:prepared.directorReview};
}
export async function getLivePrincipal(c:Context){return result(c,await read(c))}
/** Called only while the existing tenant and project claims are held. */
async function releaseWelcomeKitResult(c:Context,r:LiveRecord){
 const base=await result(c,r);
 if(process.env.EA_WELCOME_KIT_PUBLICATION_ENABLED!=='1')return {...base,welcomeKit:{state:'disabled'}};
 try{
  const id='factory-project-'+c.scope.projectId;
  const project=await loadStudioRecordStrict<FactoryProject>('media',id,'ea-factory');
  if(!project||!project.context)throw Error('Durable project required');
  const generated=generateReleaseWelcomeKits(project,r);
  if(generated.artifacts.length!==(project.context.artifacts?.length??0)){
   const at=new Date().toISOString();
   const next={...project,updatedAt:at,context:{...project.context,artifacts:generated.artifacts,updatedAt:at}};
   await saveStudioRecordStrict({recordType:'media',id,organizationId:'ea-factory',title:'Factory Project',payload:next,expected:project});
  }
  return {...base,welcomeKit:{state:generated.state,reason:generated.reason,draftCount:generated.drafts.length}};
 }catch{return {...base,welcomeKit:{state:'blocked',reason:'Welcome kit evidence or durable storage requires review'}};}
}
export async function executeLivePrincipal(c:Context,action:'assemble'|'approve'|'release',body:FormData|{digest:string;reviewed?:boolean},oidc?:string){
 // One durable project lease covers all state transitions, including resumed installation.
 const tenantClaim=await withFactoryProjectClaim('principal-live-tenant-'+liveDigest(c.scope.organizationId),async()=>withFactoryProjectClaim('principal-live-project-'+liveDigest(c.scope.projectId),async()=>{
  const current=await resolveLivePrincipalContext(c.scope,c.actor);
  let prior=await read(current);
  if(action==='assemble'){
   if(prior)throw Error('Existing review is immutable; use its recorded digest');
   if(!(body instanceof FormData)||body.get('authorizedDesigns')!=='yes')throw Error('Explicit permission for provider analysis required');
   const a=body.get('website'),b=body.get('portal');let reqs:unknown;
   try{reqs=JSON.parse(String(body.get('requirements')))}catch{throw Error('Invalid requirements')}
   const requirements=z.array(z.string().trim().min(1).max(300).refine(s=>!/[<>\u0000-\u001f]/.test(s))).min(1).max(20).parse(reqs);
   if(!(a instanceof File)||!(b instanceof File)||a.size>1500000||b.size>1500000)throw Error('Two bounded design images required');
   const siteBytes=Buffer.from(await a.arrayBuffer()),portalBytes=Buffer.from(await b.arrayBuffer());
   const siteMeta=readPrincipalImage(siteBytes,a.type),portalMeta=readPrincipalImage(portalBytes,b.type);
   if(siteMeta.sha256===portalMeta.sha256)throw Error('Distinct designs required');
   const gateway=resolvePrincipalGateway(getAIGatewayConfig(),oidc),direct=resolveVisionCriticProvider();
   if(!gateway&&!direct.ready)throw Error('Approved vision provider unavailable');
   const analyze=(base64:string,mime:string,prompt:string)=>gateway?analyzePrincipalGateway(gateway,base64,mime,prompt):critiqueScreenshotWithConfiguredProvider(base64,mime,prompt);
   const assembly=await assemblePrincipalFromImages({p:current.scope,id:current.scope.projectId,businessName:current.org.name,reqs:requirements,siteBytes,portalBytes,siteMeta,portalMeta,siteMime:a.type,portalMime:b.type,requestDigest:liveDigest({scope:current.scope,website:siteMeta.sha256,portal:portalMeta.sha256,requirements}),analyze,live:true});
   if(assembly.mapping.missing.length)throw Error('Unmapped business requirements');
   const solution=buildFactorySolutionSnapshot(assembly,current.scope.organizationId,current.scope.projectId);
   const {plan}=await preflight(current,solution);
   const payload={scope:current.scope,solution,admitted:[...plan.admitted].sort(),websiteDigest:liveDigest(buildLivePrincipalWebsite(solution,current.scope.portalSlug)),packagePurchased:current.client.packagePurchased,commerceOfferId:current.client.commerceOfferId};
   prior=await save(current,createLiveRecord(payload,current.actor),null);
   return result(current,prior);
  }
  if(!prior||body instanceof FormData)throw Error('Review package required');
  const requested=body.digest;
  if(action==='approve'){
   const review=preparePrincipalWebsitePublication(websiteInput(current,prior));
   if(!review.directorGate.ok)throw Error('Experience Director approval required');
   return result(current,await save(current,approveLiveRecord(prior,current.scope,current.actor,requested,body.reviewed===true),prior));
  }
  const record=canReleaseLiveRecord(prior,current.scope,requested);
  if(record.status==='published')return releaseWelcomeKitResult(current,record);
  if(current.client.packagePurchased!==record.payload.packagePurchased||current.client.commerceOfferId!==record.payload.commerceOfferId)throw Error('Approved package changed');
  const reviewer=await findMembership(record.approvedBy!,current.scope.organizationId);
  if(!reviewer||reviewer.status!=='active'||!['admin','owner'].includes(reviewer.role))throw Error('Approver authority revoked');
  const control=await getControlPlaneReleaseState(current.project.client);
  if(!control.ok||!control.ready)throw Error('Control Plane release gates not ready');
  const review=preparePrincipalWebsitePublication(websiteInput(current,record));
  if(!review.directorGate.ok||review.websiteDigest!==record.payload.websiteDigest)throw Error('Reviewed website no longer passes');
  const existing=await findPrincipalPublishedSiteStrict(current.scope.organizationId,current.scope.portalSlug);
  if(existing&&existing.id!==livePageId(record.payload))throw Error('Existing live website preserved');
  const {plan,installation}=await preflight(current,record.payload.solution);
  if(!same(plan.admitted,record.payload.admitted))throw Error('Approved module set changed');
  const publishing=await save(current,{...record,status:'publishing'},record);
  if(installation==='install'){
   const installed=await ensureTenantFoundation({portalSlug:current.scope.portalSlug,clientName:current.client.clientName,organizationName:current.org.name,clientRecordId:current.client.id,packagePurchased:current.client.packagePurchased,commerceOfferId:current.client.commerceOfferId,requestedModuleIds:record.payload.admitted,assemblyMode:'certified'});
   if(installed.orgId!==current.scope.organizationId||!installed.assemblyEvidence)throw Error('Certified installation identity mismatch');
  }
  const final=await preflight(current,record.payload.solution);
  if(final.installation!=='reuse')throw Error('Certified installation incomplete');
  const slug=current.scope.portalSlug,org=current.scope.organizationId;
  // Preserve an existing member home; a new home uses approved copy and canonical module names.
  if(!await getPortalMemberHome(slug,org)){
   const home={...buildDefaultMemberHome({portalSlug:slug,organizationId:org,organizationName:current.org.name}),purpose:record.payload.solution.portal.description,talkingPoint:record.payload.solution.portal.headline,tiles:record.payload.solution.portal.modules.map(m=>m.name).slice(0,8)};
   await savePortalMemberHome(home);
  }
  const savedHome=await loadStudioRecordStrict<PortalMemberHome>('experience','member-home-'+slug,org);
  if(savedHome?.organizationId!==org||savedHome.portalSlug!==slug)throw Error('Durable member home not verified');
  const site=await publishWebsiteThroughDirectorGate(websiteInput(current,record));
  if(!site.ok||!site.siteUrl||site.pageId!==livePageId(record.payload)||!site.directorGate?.ok)throw Error('Website publication not verified');
  const bridge=await registerFactoryWiredControlPlane({project:current.project,portalUrl:publicPortalUrl(slug),productionUrl:site.siteUrl,websiteStatus:'live'});
  if(!bridge.ok)throw Error('Monitoring registration not verified');
  const fulfillment=await persistFactoryFulfillment({projectId:current.scope.projectId,websiteStatus:'live',websiteUrl:site.siteUrl,previewPath:site.previewPath,portalSlug:slug,organizationId:org,portalUrl:publicPortalUrl(slug),portalLoginUrl:publicPortalLoginUrl(slug),portalProvisioned:true,loginCtaPresent:true,memberHomeSaved:true,directorGateVerified:true,controlPlane:{verified:true,manifestRecordId:bridge.manifestRecordId,governanceRecordId:bridge.governanceRecordId,acceptanceRecordId:bridge.acceptanceRecordId}});
  if(fulfillment.status!=='verified'||!await verifyFactoryProjectDurable(current.scope.projectId))throw Error('Durable fulfillment incomplete');
  return releaseWelcomeKitResult(current,await save(current,{...record,status:'published',siteUrl:site.siteUrl},publishing));
 }));
 if(!tenantClaim.acquired||!tenantClaim.result.acquired)throw Error('Tenant or project operation already running');
 return tenantClaim.result.result;
}
