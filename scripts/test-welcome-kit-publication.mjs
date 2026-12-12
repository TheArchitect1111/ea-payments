import assert from 'node:assert/strict';
import {welcomeKitHash,selectApprovedWelcomeKit} from '../lib/client-delivery/approved-welcome-kit.mjs';
import {prepareKitReview,approveKitReview,validateKitPublication,reviewRecordId} from '../lib/client-delivery/welcome-kit-publication.mjs';
const tenant={organizationId:'recSyntheticA',portalSlug:'fictional-a'};
const projectId='project-a',releaseId='a'.repeat(64),role='viewer';
const body={schemaVersion:1,projectId,tenantId:tenant.organizationId,releaseId,role,welcome:{solution:'Fictional solution',outcome:'Practice a task',firstTask:'Open dashboard'},support:{channel:'Test support'},guide:[{title:'Open dashboard',route:'/portal/fictional-a',steps:['Select Dashboard.'],expected:'Dashboard opens.'}],completion:{limitations:[]}};
const contentHash=welcomeKitHash(body);
const kit={...body,contentHash,status:'draft',publicationAllowed:false};
const artifact={id:'report-a',projectId,kind:'report_pack',providerId:'report-builder',data:{welcomeKitDraft:kit}};
const gate={id:'gate-a',projectId,kind:'review_gate',data:{reviewGate:{id:'review-a',gateId:'welcome-kit-client-approval',provenance:{sourceArtifactIds:[artifact.id],notes:'Draft hash: '+contentHash}}}};
const project={id:projectId,pipelineStatus:'COMPLETE',fulfillment:{projectId,status:'verified',portal:{organizationId:tenant.organizationId,slug:tenant.portalSlug,accessProvisioned:true},qa:{verified:true},controlPlane:{verified:true},blockers:[]},context:{projectId,artifacts:[artifact,gate]}};
const release={digest:releaseId,status:'published',payload:{scope:{...tenant,projectId}}};
const input={project,release,tenant,role,artifactId:artifact.id,contentHash,preparedBy:'maker@example.invalid'};
const review=prepareKitReview(input);
const approval={reviewer:'reviewer@example.invalid',contentHash,reviewed:true,approvedAt:'2026-12-12T00:00:00Z'};
const published=approveKitReview(review,approval);
const tests=[
 ()=>assert.equal(review.state,'prepared'),
 ()=>assert.equal(selectApprovedWelcomeKit(review,tenant,role),null),
 ()=>assert.equal(published.state,'published'),
 ()=>assert(selectApprovedWelcomeKit(published,tenant,role)),
 ()=>assert.equal(validateKitPublication(published,null,tenant,role),published),
 ()=>assert.throws(()=>prepareKitReview({...input,release:{...release,status:'approved'}})),
 ()=>assert.throws(()=>prepareKitReview({...input,release:{...release,digest:'b'.repeat(64)}})),
 ()=>assert.throws(()=>prepareKitReview({...input,tenant:{...tenant,organizationId:'recSyntheticB'}})),
 ()=>assert.throws(()=>prepareKitReview({...input,role:'owner'})),
 ()=>assert.throws(()=>prepareKitReview({...input,project:{...project,pipelineStatus:'QA'}})),
 ()=>assert.throws(()=>prepareKitReview({...input,project:{...project,fulfillment:{...project.fulfillment,blockers:['Unverified']}}})),
 ()=>assert.throws(()=>prepareKitReview({...input,project:{...project,context:{projectId,artifacts:[artifact]}}})),
 ()=>assert.throws(()=>prepareKitReview({...input,contentHash:'b'.repeat(64)})),
 ()=>assert.throws(()=>approveKitReview(review,{...approval,reviewer:'MAKER@example.invalid'})),
 ()=>assert.throws(()=>approveKitReview(review,{...approval,reviewed:false})),
 ()=>assert.throws(()=>approveKitReview(review,{...approval,contentHash:'b'.repeat(64)})),
 ()=>assert.throws(()=>approveKitReview(published,approval)),
 ()=>assert.throws(()=>validateKitPublication(published,{projectId:'unrelated'},tenant,role)),
 ()=>assert.notEqual(reviewRecordId(tenant,role,projectId,contentHash),reviewRecordId(tenant,'owner',projectId,contentHash)),
 ()=>assert.equal(selectApprovedWelcomeKit(published,tenant,'owner'),null)
];
for(const test of tests)test();
console.log('WELCOME KIT PUBLICATION POLICY PASS: '+tests.length+'/'+tests.length);
