import {createHash,createPublicKey,verify} from 'node:crypto'
import {beforeBuild} from './factory-stack.mjs'
import {listWorkOrdersFromArtifacts} from './factory-work-order.mjs'

function canonical(x){
 if(Array.isArray(x))return x.map(canonical)
 if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]))
 return x
}
export const digest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex')
export function inspectPremium(projectId,artifacts,target = ''){
 const results=[]
 const orders=listWorkOrdersFromArtifacts(artifacts)
 const outputs=artifacts.filter(a=>a.kind==='deliverable').map(a=>a.data?.deliverable)
 if(new Set(artifacts.map(a=>a.id)).size!==artifacts.length||!orders.length||!outputs.length||artifacts.some(a=>a.projectId!==projectId)||
 outputs.some(d=>!d?.workOrderIds?.length||d.workOrderIds.some(id=>!orders.some(o=>o.id===id&&o.status==='complete'))))
 return [{accepted:false,reason:'Unbound project or deliverable'}]
 for(const order of orders){
  if(order.status==='cancelled')continue
  const result={id:order.id,accepted:false,reason:'Missing or invalid independent render review'}
  results.push(result)
  try {
   const plan=order.payload.stack
   const output=artifacts.find(a=>a.id===plan.output)
   const deliverable=outputs.find(d=>d.id===order.payload.deliverableId&&d.workOrderIds.includes(order.id))
   if(!artifacts.some(a=>a.kind==='work_order'&&a.data?.workOrder?.id===order.id&&a.data.workOrder.status==='ready'&&a.data.workOrder.projectId===projectId&&a.data.workOrder.title===order.title))continue
   if(order.status!=='complete'||order.projectId!==projectId||!output||!deliverable?.artifactIds.includes(output.id))continue
   const sources=deliverable.artifactIds.map(id=>artifacts.find(a=>a.id===id))
   if(!order.provenance.sourceArtifactIds.some(id=>plan.knowledge.includes(id))||deliverable.projectId!==projectId||sources.some(a=>!a)||!plan.knowledge.length)continue
   const expected=beforeBuild(order,{projectId,artifacts:artifacts.filter(a=>plan.knowledge.includes(a.id))},plan.tool)
   if(digest(plan)!==digest({...expected,output:output.id}))continue
   const review=artifacts.filter(a=>a.kind==='experience_review'&&a.data?.premium?.order===order.id).at(-1)?.data
   const p=review?.premium
   const key=createPublicKey(process.env.EA_STACK_REVIEW_PUBLIC_KEY.replaceAll('\\n','\n'))
   if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(digest(p)),key,Buffer.from(review.signature,'base64')))continue
   if((target && p.target!==target)||p.project!==projectId||p.binding!==digest({order,deliverable,sources})||p.reviewer===plan.tool||!p.reviewer?.trim()||
     p.criticalDefects!==0||p.inspected!==true||!p.reference?.trim()||!p.comparison?.trim()||
     !/^[0-9a-f]{64}$/.test(p.renderSha256)||!p.renderArtifactId||
     !artifacts.some(a=>a.id===p.renderArtifactId&&a.data?.renderSha256===p.renderSha256)||
     !['visual','functionality','accessibility','brand'].every(k=>Number.isFinite(p.scores?.[k])&&p.scores[k]>=9&&p.scores[k]<=10))continue
   Object.assign(result,{accepted:true,reason:'Signed review verified',review:digest(p),render:p.renderSha256})
  }catch{ /* Untrusted or incomplete records stay blocked. */ }
 }
 return results.length?results:[{accepted:false,reason:'No active work'}]
}
