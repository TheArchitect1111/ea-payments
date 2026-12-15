/* EA Mastery original implementation. Internal server-side domain only; not a public endpoint. */
function requireText(v,n,max=300){if(typeof v!=="string"||!v.trim()||v.length>max)throw Error("Invalid "+n);return v.trim()}

function requireId(v,n){if(typeof v!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(v))throw Error("Invalid "+n);return v}

function clone(v){return JSON.parse(JSON.stringify(v))}

function scopeOf(s){return {organizationId:requireId(s.organizationId,"organization"),portalSlug:requireId(s.portalSlug,"portal"),learnerId:requireId(s.learnerId,"learner")}}

function checkScope(s,a){const scope=scopeOf(a);if(Object.keys(scope).some(k=>s.scope[k]!==scope[k]))throw Error("Learning scope denied")}

function validateCourse(raw){
  const c=clone(raw);requireId(c.id,"course");requireId(c.revision,"revision");requireText(c.title,"title");
  if(!Array.isArray(c.nodes)||!c.nodes.length||c.nodes.length>100)throw Error("Invalid nodes");
  const ids=new Set();
  for(const n of c.nodes){
    requireId(n.id,"node");if(ids.has(n.id))throw Error("Duplicate node");ids.add(n.id);
    requireText(n.title,"node title");requireText(n.lesson,"lesson",8000);
    if(!Array.isArray(n.sources)||!n.sources.length||n.sources.length>20)throw Error("Source required");
    for(const s of n.sources){requireText(s.label,"source label");requireText(s.reference,"source reference",1000)}
    if(!Array.isArray(n.requires)||new Set(n.requires).size!==n.requires.length)throw Error("Invalid prerequisites");
    if(!Array.isArray(n.questions)||n.questions.length<3||n.questions.length>20)throw Error("Question bank requires at least three checks");
    const qids=new Set();
    for(const q of n.questions){
      requireId(q.id,"question");if(qids.has(q.id))throw Error("Duplicate question");qids.add(q.id);
      requireText(q.prompt,"question prompt",2000);
      if(!Array.isArray(q.options)||q.options.length<2||q.options.length>8)throw Error("Invalid choices");
      const keys=new Set();
      for(const o of q.options){requireId(o.id,"option");requireText(o.text,"option text",1000);if(keys.has(o.id))throw Error("Duplicate choice");keys.add(o.id)}
      if(!keys.has(q.correct))throw Error("Missing answer");
    }
  }
  const byId=new Map(c.nodes.map(n=>[n.id,n])), visiting=new Set(), visited=new Set(), order=[];
  function visit(id){if(visiting.has(id))throw Error("Prerequisite cycle");if(visited.has(id))return;const n=byId.get(id);if(!n)throw Error("Unknown prerequisite");visiting.add(id);for(const p of n.requires)visit(p);visiting.delete(id);visited.add(id);order.push(id)}
  for(const n of c.nodes)visit(n.id);
  return {...c,order};
}

function enroll(course,actor,sessionId){
  const c=validateCourse(course);return {schema:1,scope:scopeOf(actor),id:requireId(sessionId,"session"),courseId:c.id,revision:c.revision,version:0,evidence:[],receipts:[]};
}

function assertCourse(state,c){if(state.courseId!==c.id||state.revision!==c.revision)throw Error("Course revision mismatch")}

function nextStep(course,state,actor){
  checkScope(state,actor);const c=validateCourse(course);assertCourse(state,c);
  const complete=new Set(state.evidence.filter(e=>e.phase==="practice"&&e.correct).map(e=>e.nodeId));
  const n=c.order.map(id=>c.nodes.find(x=>x.id===id)).find(x=>!complete.has(x.id)&&x.requires.every(p=>complete.has(p)));
  if(!n)return {status:"completed",completed:complete.size,total:c.nodes.length,version:state.version};
  const ev=state.evidence.filter(e=>e.nodeId===n.id), baseline=ev.find(e=>e.phase==="baseline"),practice=ev.filter(e=>e.phase==="practice");
  const phase=baseline?"practice":"baseline";const q=phase==="baseline"?n.questions[0]:n.questions[1+practice.length%(n.questions.length-1)];
  const review=baseline&&(!baseline.correct||baseline.confidence==="low"||practice.some(e=>!e.correct));
  return {status:"active",version:state.version,completed:complete.size,total:c.nodes.length,node:{id:n.id,title:n.title,sources:clone(n.sources),...(review?{lesson:n.lesson}:{})},phase,question:{id:q.id,prompt:q.prompt,options:clone(q.options)}};
}

function applyAnswer(course,state,actor,command){
  checkScope(state,actor);const c=validateCourse(course);assertCourse(state,c);
  const eventId=requireId(command.eventId,"event"), questionId=requireId(command.questionId,"question"),choiceId=requireId(command.choiceId,"choice");
  if(!["low","medium","high"].includes(command.confidence))throw Error("Confidence required");
  if(!Number.isSafeInteger(command.expectedVersion)||command.expectedVersion<0)throw Error("Invalid version");
  const signature=JSON.stringify([command.expectedVersion,questionId,choiceId,command.confidence]);
  const old=state.receipts.find(r=>r.eventId===eventId);
  if(old){if(old.signature!==signature)throw Error("Event replay conflict");return {state:clone(state),receipt:clone(old),replayed:true}}
  if(command.expectedVersion!==state.version)throw Error("Version conflict");
  if(state.receipts.length>=10000)throw Error("Session evidence limit");
  const step=nextStep(c,state,actor);if(step.status!=="active"||step.question.id!==questionId)throw Error("Question not active");
  const q=c.nodes.find(n=>n.id===step.node.id).questions.find(q=>q.id===questionId);
  if(!q.options.some(o=>o.id===choiceId))throw Error("Choice not allowed");
  const correct=q.correct===choiceId;
  const receipt={eventId,signature,nodeId:step.node.id,phase:step.phase,correct,version:state.version+1};
  const evidence={nodeId:step.node.id,questionId,phase:step.phase,choiceId,confidence:command.confidence,correct};
  const result={...clone(state),version:state.version+1,evidence:[...clone(state.evidence),evidence],receipts:[...clone(state.receipts),receipt]};
  return {state:result,receipt:clone(receipt),replayed:false};
}

async function persistAnswer(store,course,actor,sessionId,command){
  const scope=scopeOf(actor);const id=requireId(sessionId,"session");const state=await store.read(scope,id);
  if(!state||state.id!==id)throw Error("Session not found");
  const r=applyAnswer(course,state,scope,command);
  if(r.replayed)return r.receipt;
  const committed=await store.compareAndSwap(scope,id,state.version,r.state);
  if(committed!==true)throw Error("Concurrent update or durable write failure");
  const saved=await store.read(scope,id);
  if(!saved||saved.id!==id)throw Error("Durable read-back failure");
  checkScope(saved,scope);assertCourse(saved,course);
  if(!saved.receipts.some(x=>JSON.stringify(x)===JSON.stringify(r.receipt)))throw Error("Durable read-back failure");
  return r.receipt;
}
export {validateCourse,enroll,nextStep,applyAnswer,persistAnswer};
