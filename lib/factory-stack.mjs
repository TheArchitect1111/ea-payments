import index from '../config/ea-stack-index.json' with {type:'json'}

export function discoverStack(order, artifacts = []) {
 const outcome=[order.title,order.summary,order.deliverable].filter(Boolean).join(' ').trim()
 if(!outcome) throw Error('Missing outcome')
 const {product,decision='reuse',gaps={}}=order.payload||{}
 if(product && !index.products.includes(product))throw Error('Unknown offering')
 const priority=['reuse','enhance','integrate','build']
 if(!priority.includes(decision))throw Error('Unknown strategy')
 const route=index.workflows.find(w=>w?.slug===product)
 if(product&&!route)throw Error('Missing fulfillment workflow')
 const relevant=index.capabilities.filter(c=>route?.capabilities.includes(c.id)||c.tasks.includes('all')||c.tasks.includes(order.type))
 const ids=relevant.map(c=>c.id)
 const scoped=artifacts.filter(a=>a.projectId===order.projectId)
 const knowledge=scoped.filter(a=>order.provenance.sourceArtifactIds.includes(a.id)||['creative_direction','review_checklist','experience_review'].includes(a.kind))
 for(const prior of priority.slice(0,priority.indexOf(decision))){
  const gap=gaps[prior]
  if(!gap?.reason?.trim()||!ids.includes(gap.capability)||!knowledge.some(a=>a.id===gap.artifact))throw Error('Missing evidence against '+prior)
 }
 const assets=index.assets.filter(a=>a.id==='renderer/'+product||a.id==='reference/'+product||a.type==='component'&&ids.includes(a.id.split('/')[1])||outcome.toLowerCase().includes(a.id.split('/')[1].replaceAll('-',' ')))
 if(product&&(!assets.some(a=>a.id==='reference/'+product)||!assets.some(a=>a.id==='renderer/'+product)))throw Error('Required reference missing')
 return {version:index.version,outcome,route:route||null,product:product||null,relevant:ids,decision,gaps,knowledge:knowledge.map(a=>a.id),resources:assets.map(a=>a.id),protocols:['Stack First','Master Premium','EA Guard','EACP'],quality:{minimum:9,renderRequired:true,independent:true,criticalDefects:0},acceptance:'pending'}
}
export function beforeBuild(order,context,tool){
 if(!order?.provenance?.sourceArtifactIds?.length)throw Error('Discovery lineage required')
 if(context.projectId&&context.projectId!==order.projectId)throw Error('Project mismatch')
 if(context.artifacts?.some(a=>a.projectId&&a.projectId!==order.projectId))throw Error('Mixed projects')
 const ids=order.provenance.sourceArtifactIds
 if(!order.projectId || !Array.isArray(ids) || !ids.every(id=>
  typeof id==='string' && id.trim() && context.artifacts?.some(a=>a.projectId===order.projectId && a.id===id)
 )) throw Error('Unresolved discovery lineage')
 const plan=discoverStack(order,context.artifacts)
 if(!plan.relevant.includes(tool))throw Error('Unregistered builder')
 return {...plan,tool}
}
