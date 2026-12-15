/* Server-side REST adapter. No memory fallback. The database enforces the composite key and atomic version filter. */
function scopeKey(scope,id){
 const fields={organization_id:scope.organizationId,portal_slug:scope.portalSlug,learner_id:scope.learnerId,session_id:id};
 for(const v of Object.values(fields))if(typeof v!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(v))throw Error('Invalid mastery identity');
 return fields;
}
function matchState(state,scope,id){
 if(!state||state.id!==id||state.schema!==1||!Number.isSafeInteger(state.version)||state.version<0||
 state.scope?.organizationId!==scope.organizationId||state.scope?.portalSlug!==scope.portalSlug||state.scope?.learnerId!==scope.learnerId||
 !Array.isArray(state.evidence)||!Array.isArray(state.receipts))throw Error('Mastery record scope or shape mismatch');
 return state;
}
function filters(fields){return Object.entries(fields).map(([k,v])=>k+'=eq.'+encodeURIComponent(String(v))).join('&')}
export function createMasteryStore({projectRef,key,fetcher=fetch}){
 if(typeof projectRef!=='string'||!/^[a-z0-9]{20}$/.test(projectRef)||typeof key!=='string'||key.length<30)throw Error('Dedicated mastery storage is not configured');
 const base='https://'+projectRef+'.supabase.co/rest/v1/ea_mastery_sessions';
 async function request(method,query,body,prefer){
  const result=await fetcher(base+'?'+query,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});
  if(!result.ok)throw Error('Mastery storage unavailable');
  const rows=await result.json();if(!Array.isArray(rows)||rows.length>1)throw Error('Mastery storage response mismatch');return rows;
 }
 function decode(rows,scope,id){
  if(!rows.length)return null;
  const row=rows[0],identity=scopeKey(scope,id);
  if(Object.entries(identity).some(([k,v])=>row[k]!==v))throw Error('Mastery storage row scope mismatch');
  const state=matchState(row.state,scope,id);
  if(row.version!==state.version)throw Error('Mastery storage version mismatch');return state;
 }
 async function read(scope,id){
  return decode(await request('GET',filters(scopeKey(scope,id))+'&select=organization_id,portal_slug,learner_id,session_id,version,state&limit=2'),scope,id);
 }
 async function create(scope,id,state){
  matchState(state,scope,id);if(state.version!==0)throw Error('Invalid initial version');
  const fields=scopeKey(scope,id);
  const rows=await request('POST','on_conflict=organization_id,portal_slug,learner_id,session_id',{...fields,version:0,state},'resolution=ignore-duplicates,return=representation');
  if(rows.length)decode(rows,scope,id);
  const stored=await read(scope,id);
  if(!stored||stored.courseId!==state.courseId||stored.revision!==state.revision)throw Error('Mastery enrollment read-back failure');
  return stored;
 }
 async function compareAndSwap(scope,id,version,state){
  matchState(state,scope,id);
  if(!Number.isSafeInteger(version)||version<0||state.version!==version+1)throw Error('Invalid mastery version');
  const rows=await request('PATCH',filters({...scopeKey(scope,id),version}),{version:state.version,state},'return=representation');
  if(!rows.length)return false;
  const saved=decode(rows,scope,id);
  if(!saved||saved.version!==state.version)throw Error('Mastery commit mismatch');
  return true;
 }
 return {read,create,compareAndSwap};
}
