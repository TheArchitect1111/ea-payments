import assert from 'node:assert/strict';
import {generateReleaseWelcomeKits} from '../lib/client-delivery/release-welcome-kit.mjs';
import {prepareKitReview,approveKitReview} from '../lib/client-delivery/welcome-kit-publication.mjs';
import {selectApprovedWelcomeKit,welcomeKitPlainText} from '../lib/client-delivery/approved-welcome-kit.mjs';
const at='2026-12-12T00:00:00Z';
function fixture(suffix,role){
 const projectId='project-'+suffix,organizationId='recFictional'+suffix,portalSlug='fictional-'+suffix.toLowerCase(),releaseId=(suffix==='A'?'a':'b').repeat(64);
 const tenant={organizationId,portalSlug};
 const scope={...tenant,projectId};
 const release={status:'published',digest:releaseId,payload:{scope,admitted:['dashboard','training']}};
 const sourceId='artifact-qa-'+suffix;
 const evidence={projectId,tenantId:organizationId,releaseId,role,solution:'Fictional '+suffix,outcome:'Practice a task',support:'Test support',scopeEvidenceIds:[sourceId],supportEvidenceIds:[sourceId],tasks:[{enabled:true,role,releaseId,title:'Open dashboard',route:'/portal/'+portalSlug,steps:['Select Dashboard.'],expected:'Dashboard opens.',evidenceIds:[sourceId]}]};
 const source={id:sourceId,projectId,kind:'document',providerId:'qa-fixture',provenance:{capabilityId:'qa',sourceType:'welcome_kit_release_evidence',collectedAt:at},data:{welcomeKitEvidence:evidence}};
 const project={id:projectId,pipelineStatus:'COMPLETE',fulfillment:{projectId,status:'verified',portal:{organizationId,slug:portalSlug,accessProvisioned:true},qa:{verified:true},controlPlane:{verified:true},blockers:[]},context:{projectId,artifacts:[source]}};
 return {project,release,tenant,role,source};
}
let count=0;const check=fn=>{fn();count++;};
const a=fixture('A','viewer'),b=fixture('B','owner');
for(const f of [a,b]){
 const result=generateReleaseWelcomeKits(f.project,f.release,at);
 check(()=>assert.equal(result.state,'review_ready'));
 check(()=>assert.equal(result.drafts.length,1));
 const project={...f.project,context:{...f.project.context,artifacts:result.artifacts}};
 const artifact=result.artifacts.find(x=>x.id===result.drafts[0]);
 const contentHash=artifact.data.welcomeKitDraft.contentHash;
 const review=prepareKitReview({project,release:f.release,tenant:f.tenant,role:f.role,artifactId:artifact.id,contentHash,preparedBy:'maker@example.invalid'});
 check(()=>assert.equal(selectApprovedWelcomeKit(review,f.tenant,f.role),null));
 const published=approveKitReview(review,{reviewer:'reviewer@example.invalid',contentHash,reviewed:true,approvedAt:at});
 const view=selectApprovedWelcomeKit(published,f.tenant,f.role);
 check(()=>assert(view));
 check(()=>assert(welcomeKitPlainText(view).includes('Fictional ')));
 check(()=>assert.equal(selectApprovedWelcomeKit(published,f===a?b.tenant:a.tenant,f.role),null));
 check(()=>assert.equal(selectApprovedWelcomeKit(published,f.tenant,f.role==='viewer'?'owner':'viewer'),null));
 const replay=generateReleaseWelcomeKits(project,f.release,at);
 check(()=>assert.equal(replay.artifacts.length,result.artifacts.length));
 check(()=>assert.deepEqual(replay.drafts,result.drafts));
}
check(()=>assert.equal(generateReleaseWelcomeKits({...a.project,context:{...a.project.context,artifacts:[]}},a.release,at).state,'blocked'));
check(()=>assert.equal(generateReleaseWelcomeKits(a.project,{...a.release,status:'approved'},at).state,'blocked'));
check(()=>assert.equal(generateReleaseWelcomeKits(a.project,b.release,at).state,'blocked'));
check(()=>assert.equal(generateReleaseWelcomeKits(a.project,{...a.release,digest:'c'.repeat(64)},at).state,'blocked'));
const unsafe={...a.source,data:{welcomeKitEvidence:{...a.source.data.welcomeKitEvidence,tasks:[{...a.source.data.welcomeKitEvidence.tasks[0],route:'/portal/fictional-b'}]}}};
check(()=>assert.equal(generateReleaseWelcomeKits({...a.project,context:{...a.project.context,artifacts:[unsafe]}},a.release,at).drafts.length,0));
console.log('TWO-TENANT RELEASE TO APPROVED GUIDE PASS: '+count+'/'+count);
