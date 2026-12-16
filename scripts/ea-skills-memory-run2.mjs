import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,renameSync,existsSync} from "node:fs";
import {resolve} from "node:path";
import {createPilotMemory,evaluateCompletion} from "../experiments/ea-skills-memory/pilot.mjs";
import {createProjectContext,appendProjectContextArtifacts,appendProjectContextOutput} from "../lib/factory-project-context.mjs";
import {createWorkOrder,workOrderToArtifactDraft,listWorkOrdersFromArtifacts,listPendingWorkOrders} from "../lib/factory-work-order.mjs";
import {createArtifact} from "../lib/factory-artifact.mjs";
import {buildWebsiteDeliverable} from "../lib/factory-builders/website-builder.mjs";
import {listReviewGatesFromArtifacts,reviewGatesAllowPublish} from "../lib/factory-review-gate.mjs";
import {listDeliverablesFromArtifacts} from "../lib/factory-deliverable.mjs";

const dir=resolve(process.env.EA_PILOT_DIR||"");
assert.ok(process.env.EA_PILOT_DIR && dir.includes("ea-memory-pilot-"));
const commit=process.env.GITHUB_SHA;
assert.match(commit||"",/^[a-f0-9]{40}$/);
const projectId="synthetic-factory-run2",workOrderId="workorder-website-run2";
const canonical=dir+".factory.json", metricsFile=dir+".metrics.json";
const at="2026-12-16T00:00:00.000Z", builtAt="2026-12-16T00:01:00.000Z";
const criteria=["Approved sitemap matches structured site","Three required reviews remain pending"];
const keys=JSON.parse(readFileSync(dir+".credentials.json","utf8"));
const memory=(id,scope="alpha")=>createPilotMemory({origin:process.env.EA_PILOT_ORIGIN||"http://127.0.0.1:3611",token:keys[id],scope,project:projectId});
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const save=(path,value)=>{writeFileSync(path+".tmp",JSON.stringify(value),{mode:0o600});renameSync(path+".tmp",path)};
const read=path=>JSON.parse(readFileSync(path,"utf8"));
const mk=(kind,id,data,capabilityId="planning",sourceArtifactIds=["artifact-discovery-run2"])=>createArtifact({kind,id,projectId,providerId:capabilityId,provenance:{capabilityId,sourceArtifactIds},data},at);
const seed=()=>{
  let ctx=createProjectContext({projectId,client:"Synthetic Studio",goal:"Test structured production",deliverable:"Website"},"PLANNING",at);
  const wo=createWorkOrder({id:workOrderId,projectId,type:"website",title:"Synthetic Studio website",acceptanceCriteria:criteria,provenance:{sourceArtifactIds:["artifact-discovery-run2"],seedClient:"Synthetic Studio"}},at);
  const planning=[mk("organization_profile","artifact-discovery-run2",{name:"Synthetic Studio"},"discovery",[]),
    mk("website_sitemap","artifact-sitemap-run2",{nodes:[{path:"/",title:"Home"},{path:"/services",title:"Services"},{path:"/contact",title:"Contact"}]}),
    mk("navigation_tree","artifact-nav-run2",{primary:[{label:"Home",href:"/"},{label:"Services",href:"/services"},{label:"Contact",href:"/contact"}]}),
    createArtifact({...workOrderToArtifactDraft(wo),projectId},at)];
  return appendProjectContextArtifacts(ctx,planning,at);
};
function produce(ctx){
  const pending=listPendingWorkOrders(ctx.artifacts,"website");
  if(!pending.length)return {ctx,calls:0};
  assert.equal(pending.length,1);
  const result=buildWebsiteDeliverable(pending[0],{artifacts:ctx.artifacts,projectId,seedClient:"Synthetic Studio"},builtAt);
  assert.equal(result.ok,true);
  return {ctx:appendProjectContextArtifacts(ctx,result.drafts.map(d=>createArtifact({...d,projectId},builtAt)),builtAt),calls:1};
}
function evidenceFor(ctx){
  const wo=listWorkOrdersFromArtifacts(ctx.artifacts).find(w=>w.id===workOrderId);
  assert.ok(wo && wo.projectId===projectId);
  const site=ctx.artifacts.find(a=>a.kind==="website_site"), plan=ctx.artifacts.find(a=>a.kind==="website_sitemap");
  const gates=listReviewGatesFromArtifacts(ctx.artifacts);
  assert.ok(site && plan && site.projectId===projectId && site.data.workOrderId===workOrderId);
  const sitemapOK=JSON.stringify(site.data.pages.map(p=>[p.path,p.title]))===JSON.stringify(plan.data.nodes.map(p=>[p.path,p.title]));
  const gatesOK=gates.length===3 && gates.every(g=>g.required && g.status==="pending" && g.projectId===projectId && g.workOrderIds.includes(workOrderId)) && !reviewGatesAllowPublish(gates).ok;
  const evidence=[{criterion:criteria[0],passed:sitemapOK,artifactId:site.id,sha256:hash(site)},{criterion:criteria[1],passed:gatesOK,artifactId:"artifact-review-set-run2",sha256:hash(gates)}].map(e=>({...e,projectId,workOrderId,commit}));
  return {wo,evidence,result:evaluateCompletion({workOrder:wo,commit,evidence})};
}
async function recover(reader,ctx,expectedCommit=commit){
  const search=await reader.searchCheckpoint(workOrderId);
  const matches=search.results;
  assert.ok(Array.isArray(matches)&&matches.length,"no checkpoint");
  // Fetch original structured source, never execute returned text. Reject ambiguity.
  const sources=[...new Set(matches.map(x=>x.sourceId))];
  assert.equal(sources.length,1,"ambiguous memory");
  const original=await reader.getSource(sources[0]);
  assert.ok(original.record&&!original.supersededBy,"invalid memory source");
  const messages=original.record.messages;
  assert.equal(messages.length,1);
  const p=JSON.parse(messages[0].content);
  assert.equal(p.workOrderId,workOrderId);
  assert.equal(p.commit,expectedCommit,"stale commit");
  assert.equal(p.artifactId,"artifact-context-run2");
  assert.equal(p.sha256,hash(ctx),"canonical digest mismatch");
  assert.equal(p.state,"verified");
  assert.equal(ctx.projectId,projectId);
  return p;
}
const mode=process.argv[2];
if(mode==="build"){
  assert.ok(!existsSync(canonical),"refusing to overwrite existing canonical fixture");
  const start=seed(), built=produce(start);
  assert.equal(built.calls,1);
  const inspected=evidenceFor(built.ctx);
  assert.equal(inspected.result.complete,true);
  assert.equal(inspected.result.requiresIndependentApproval,true);
  save(canonical,built.ctx);
  save(metricsFile,{initialBuilderCalls:built.calls});
  const writer=memory("writer");
  const p={workOrderId,commit,eventId:"factory-context-run2",artifactId:"artifact-context-run2",sha256:hash(built.ctx),state:"verified"};
  const result=await writer.saveCheckpoint(p);
  assert.ok(result.id);
  console.log("PASS worker A built actual Factory structured deliverable and checkpointed canonical context; publication blocked");
}else if(mode==="resume"){
  const ctx=read(canonical), reader=memory("reader");
  await recover(reader,ctx);
  await assert.rejects(recover(reader,{...ctx,pipelineStatus:"ALTERED"}),/canonical digest mismatch/);
  await assert.rejects(recover(reader,ctx,"0".repeat(40)),/stale commit/);
  await assert.rejects(memory("beta").searchCheckpoint(workOrderId),/HTTP 403/);
  assert.deepEqual((await memory("beta","beta").searchCheckpoint(workOrderId)).results,[]);
  const before=hash(ctx), resumed=produce(ctx);
  assert.equal(resumed.calls,0);
  assert.equal(hash(resumed.ctx),before);
  assert.equal(listDeliverablesFromArtifacts(resumed.ctx.artifacts).length,1);
  const result=evidenceFor(resumed.ctx);
  assert.equal(result.result.complete,true);
  assert.equal(result.result.requiresIndependentApproval,true);
  assert.equal(evaluateCompletion({workOrder:result.wo,commit,evidence:result.evidence.slice(0,1)}).complete,false);
  const naive=produce(seed());
  assert.equal(naive.calls,1);
  // Native Factory pending-work logic already skips completed work with canonical context.
  const native=produce(ctx);
  assert.equal(native.calls,0);
  const next=appendProjectContextOutput(resumed.ctx,{id:"run2-independent-review-handoff",kind:"pilot-handoff",worker:"synthetic-worker-b",payload:{next:"Independent review",approvalGranted:false}},builtAt);
  save(canonical,next);
  save(metricsFile,{...read(metricsFile),resumedBuilderCalls:resumed.calls,naiveRestartBuilderCalls:naive.calls,nativeCanonicalResumeBuilderCalls:native.calls,duplicateDeliverables:0,criteriaVerified:result.result.rows.length,approvalGranted:false});
  console.log("PASS worker B recalled live checkpoint, rejected tampered/stale data, skipped duplicate manufacture, advanced to independent review");
  console.log(JSON.stringify(read(metricsFile)));
}else if(mode==="verify"){
  const ctx=read(canonical), m=read(metricsFile);
  assert.equal(m.initialBuilderCalls,1);
  assert.equal(m.resumedBuilderCalls,0);
  assert.equal(m.nativeCanonicalResumeBuilderCalls,0);
  assert.equal(m.approvalGranted,false);
  assert.equal(listDeliverablesFromArtifacts(ctx.artifacts).length,1);
  assert.equal(reviewGatesAllowPublish(listReviewGatesFromArtifacts(ctx.artifacts)).ok,false);
  assert.equal(ctx.outputs.find(o=>o.id==="run2-independent-review-handoff").payload.approvalGranted,false);
  assert.equal(evidenceFor(ctx).result.complete,true);
  console.log("PASS independent process verified preserved artifacts, zero duplicate builder calls and mandatory approval boundary");
}else throw Error("expected build, resume or verify");
