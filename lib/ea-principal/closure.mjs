// Dependency selection and checkpointing for EA Principal. No network or release authority.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {dirname} from 'node:path';
import assert from 'node:assert/strict';
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function save(path,data){
 mkdirSync(dirname(path),{recursive:true});
 const tmp=path+'.'+process.pid+'.tmp';
 writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{mode:0o600});
 renameSync(tmp,path);
}
export function inspectGraph(tasks) {
 const byId=new Map(tasks.map(t=>[t.id,t])),seen=new Set(),stack=new Set(),order=[];
 assert.equal(byId.size,tasks.length,'duplicate task');
 function visit(id){
  if(seen.has(id))return;
  assert(!stack.has(id),'dependency cycle');stack.add(id);
  const task=byId.get(id);assert(task&&/^[a-z][a-z0-9-]*$/.test(id),'unknown task');
  assert(Array.isArray(task.inputs)&&task.inputs.length,'untracked task');
  for(const dep of task.needs??[])visit(dep);
  stack.delete(id);seen.add(id);order.push(task);
 }
 for(const id of byId.keys())visit(id);
 return order;
}
export function select(tasks,{fingerprint,previous={},context,unknownChange=false}){
 const keys=new Map();
 return inspectGraph(tasks).map(t=>{
  const key=digest([context,t,t.inputs.map(p=>[p,fingerprint(p)]),(t.needs??[]).map(dep=>keys.get(dep))]);
  keys.set(t.id,key);
  const past=Object.hasOwn(previous,t.id)?previous[t.id]:null;
  const reuse=!unknownChange&&past?.status==='PASS'&&past.key===key&&!!past.source;
  return {...t,key,reuse};
 });
}
// Producers are fixed by the calling application. No commands come from receipts.
export async function execute(plan,{run,previous={},checkpoint=()=>{}}){
 const results=Object.create(null);
 for(const task of plan){
  const blocked=(task.needs??[]).filter(id=>results[id]?.status!=='PASS');
  if(blocked.length)results[task.id]={status:'BLOCKED',blocked};
  else if(task.reuse)results[task.id]={...previous[task.id],reused:true};
  else {
   let attempts=0,result;
   do{
    attempts++;
    try{result=await run(task)}catch{result={status:'ERROR'}}
   }while(result?.status==='TRANSIENT'&&task.safeRetry===true&&attempts<2);
   results[task.id]={key:task.key,status:result?.status==='PASS'&&result.source?'PASS':'FAIL',
    source:result?.source??null,attempts,reused:false};
  }
  checkpoint(results);
 }
 return results;
}
export function loadJson(file){return JSON.parse(readFileSync(file,'utf8'))}
export function evaluate({cells,receipts,requirements,context,verified,sourceChecks}){
 const backlog={},groups=new Map(),seen=new Set();
 let total=0,done=0;
 for(const [id,names] of Object.entries(cells)){
  const deps=requirements(id);
  assert(deps.length&&new Set(names).size===names.length&&names.length,'invalid scope');
  const missing=[];
  for(const name of names){
   const path=id+'/'+name;
   assert(!seen.has(path));seen.add(path);total++;
   if(receipts.has(path))done++;else missing.push(name);
  }
  if(missing.length){
   backlog[id]={missing,dependencies:deps};
   for(const dep of deps){
    assert(Object.hasOwn(context,dep),'missing dependency');
    if(!groups.has(dep))groups.set(dep,[]);
    groups.get(dep).push(id);
   }
  }
 }
 assert(total>0&&done===receipts.size,'unexpected proof');
 const passed=Object.keys(sourceChecks).length>0&&Object.values(sourceChecks).every(x=>x.status==='PASS');
 return {decision:done===total&&verified===true&&passed?'READY_FOR_INDEPENDENT_RELEASE_REVIEW':'HOLD',
  productionAuthorized:false,sourceChecksPassed:passed,checks:{total,verified:done,remaining:total-done},
  cells:{total:Object.keys(cells).length,remaining:Object.keys(backlog).length},
  exceptions:[...groups].map(([id,items])=>({id,action:context[id],items})),backlog};
}
