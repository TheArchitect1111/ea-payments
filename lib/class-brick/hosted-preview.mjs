// Server-side preview contract only. No client import, public route, production database or real orders.
export function assertPreviewIdentity({environment,enabled,projectRef,actualProjectRef,runtimeRole}){
 if(environment!=="preview"||enabled!==true||!/^[a-z]{20}$/.test(projectRef??"")||projectRef!==actualProjectRef||runtimeRole!=="ea_academy_preview_runtime")throw Error("Dedicated Academy preview unavailable");
}
export function resolveClassActor({tenant,session,membership,grant}){
 const key=x=>typeof x==="string"&&/^rec[a-zA-Z0-9]+$/.test(x);
 const email=x=>typeof x==="string"?x.trim().toLowerCase():"";
 const roles={student:["viewer","staff","manager","admin","owner"],instructor:["staff","manager","admin","owner"],admin:["admin","owner"]};
 if(!key(tenant?.organizationId)||!session||session.orgId!==tenant.organizationId||session.slug!==tenant.portalSlug||!email(session.email)||!membership||membership.organizationId!==tenant.organizationId||email(membership.userEmail)!==email(session.email)||membership.status!=="active"||!key(membership.id)||!grant||grant.organizationId!==tenant.organizationId||grant.portalSlug!==tenant.portalSlug||grant.membershipId!==membership.id||grant.active!==true||!Object.hasOwn(roles,grant.role)||!roles[grant.role].includes(membership.role)||!roles[grant.role].includes(session.role))throw Error("Class membership denied");
 return {organizationId:tenant.organizationId,portalSlug:tenant.portalSlug,actorId:membership.id,active:true,role:grant.role};
}
export function createHostedClassStore({pool,environment,enabled,projectRef,verifyIdentity}){
 if(environment!=="preview"||enabled!==true||!/^[a-z]{20}$/.test(projectRef??"")||typeof pool?.connect!=="function"||typeof verifyIdentity!=="function")throw Error("Dedicated Academy preview required");
 const scope=t=>{if(!/^rec[a-zA-Z0-9]+$/.test(t?.organizationId??"")||!/^[a-z0-9][a-z0-9-]{0,79}$/.test(t?.portalSlug??""))throw Error("Invalid scope");return [t.organizationId,t.portalSlug]};
 const valid=(s,t)=>s&&s.organizationId===t.organizationId&&s.portalSlug===t.portalSlug&&s.version===1&&["courses","enrollments","orders"].every(k=>Array.isArray(s[k]))&&s.orders.length===0;
 async function access(t,op){
  const [org,slug]=scope(t),c=await pool.connect();let discard=false;
  try{
   await c.query("BEGIN");
   const r=await c.query("SELECT project_ref,current_user AS runtime_role FROM ea_academy_preview.runtime_identity WHERE singleton=true");
   if(r.rows.length!==1)throw Error("Missing preview identity");
   verifyIdentity({environment,enabled,projectRef,actualProjectRef:r.rows[0].project_ref,runtimeRole:r.rows[0].runtime_role});
   await c.query("SELECT set_config('ea_academy.organization_id',$1,true),set_config('ea_academy.portal_slug',$2,true)",[org,slug]);
   const result=await op(c,org,slug);await c.query("COMMIT");return result;
  }catch(e){try{await c.query("ROLLBACK")}catch{discard=true}throw e}finally{c.release(discard)}
 }
 return Object.freeze({
  async read(t){return access(t,async(c,o,s)=>{const r=await c.query("SELECT revision,body FROM ea_academy_preview.class_state WHERE organization_id=$1 AND portal_slug=$2",[o,s]);if(!r.rows.length)return null;if(r.rows.length!==1||!valid(r.rows[0].body,t))throw Error("Invalid tenant state");const rev=Number(r.rows[0].revision);if(!Number.isSafeInteger(rev)||rev<0)throw Error("Invalid revision");return {revision:rev,state:r.rows[0].body}})},
  async compareAndSwap(t,rev,state){scope(t);if(!Number.isSafeInteger(rev)||rev<0||rev>=Number.MAX_SAFE_INTEGER||!valid(state,t))throw Error("Invalid state or revision");const body=JSON.stringify(state);if(body.length>250000)throw Error("State limit exceeded");return access(t,async(c,o,s)=>{const r=await c.query("UPDATE ea_academy_preview.class_state SET body=$1::jsonb,revision=revision+1 WHERE organization_id=$2 AND portal_slug=$3 AND revision=$4",[body,o,s,rev]);if(![0,1].includes(r.rowCount))throw Error("Unexpected update count");return r.rowCount===1})},
  async readGrant(t,id){if(!/^rec[a-zA-Z0-9]+$/.test(id??""))throw Error("Invalid membership");return access(t,async(c,o,s)=>{const r=await c.query("SELECT organization_id,portal_slug,membership_id,role,active FROM ea_academy_preview.class_grants WHERE organization_id=$1 AND portal_slug=$2 AND membership_id=$3",[o,s,id]);if(r.rows.length!==1)return null;const g=r.rows[0];if(g.organization_id!==o||g.portal_slug!==s||g.membership_id!==id)throw Error("Invalid grant");return {organizationId:o,portalSlug:s,membershipId:id,role:g.role,active:g.active}})}
 })
}
