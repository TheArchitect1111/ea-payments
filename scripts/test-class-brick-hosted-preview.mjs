import {assertPreviewIdentity,resolveClassActor,createHostedClassStore} from '../lib/class-brick/hosted-preview.mjs';
async function tests(identity,actor,store){
 let n=0;const ok=(v,m)=>{if(!v)throw Error(m);n++};async function deny(fn){let failed=false;try{await fn()}catch{failed=true}ok(failed,"Expected denial")}
 const projectRef="abcdefghijklmnopqrst",settings={environment:"preview",enabled:true,projectRef,actualProjectRef:projectRef,runtimeRole:"ea_academy_preview_runtime"};
 identity(settings);ok(true,"identity");for(const patch of [{environment:"production"},{enabled:false},{actualProjectRef:"other"},{runtimeRole:"postgres"}])await deny(()=>identity({...settings,...patch}));
 const tenant={organizationId:"recSynthetic",portalSlug:"synthetic"},session={orgId:"recSynthetic",slug:"synthetic",email:"student@example.test",role:"viewer"},membership={id:"recMember",organizationId:"recSynthetic",userEmail:session.email,status:"active",role:"viewer"},grant={...tenant,membershipId:"recMember",role:"student",active:true};const a={tenant,session,membership,grant};
 ok(actor(a).role==="student","student");
 for(const patch of [{grant:{...grant,role:"admin"}},{grant:{...grant,role:"constructor"}},{grant:{...grant,active:false}},{grant:{...grant,membershipId:"recOther"}},{membership:{...membership,status:"suspended"}},{session:{...session,slug:"other"}},{session:{...session,email:"other@example.test"}}])await deny(()=>actor({...a,...patch}));
 let revision=0,body={...tenant,version:1,courses:[],enrollments:[],orders:[]},actual=projectRef,released=0,rollbacks=0;
 const pool={connect:async()=>({query:async(q,p)=>{
 if(q.startsWith("SELECT project_ref"))return {rows:[{project_ref:actual,runtime_role:settings.runtimeRole}]};
 if(q.startsWith("SELECT revision"))return {rows:p[0]===tenant.organizationId&&p[1]===tenant.portalSlug?[{revision,body:JSON.parse(JSON.stringify(body))}]:[]};
 if(q.startsWith("UPDATE")){if(p[1]!==tenant.organizationId||p[2]!==tenant.portalSlug||p[3]!==revision)return {rowCount:0};body=JSON.parse(p[0]);revision++;return {rowCount:1}}
 if(q.startsWith("SELECT organization_id"))return {rows:p[2]==="recMember"?[{organization_id:tenant.organizationId,portal_slug:tenant.portalSlug,membership_id:"recMember",role:"student",active:true}]:[]};
 if(q==="ROLLBACK")rollbacks++;return {rows:[]};
 },release:()=>{released++}})};
 const s=store({pool,environment:"preview",enabled:true,projectRef,verifyIdentity:identity});
 ok((await s.read(tenant)).revision===0,"read");
 ok(await s.compareAndSwap(tenant,0,{...body,courses:[{id:"course1"}]}),"write");
 ok(!(await s.compareAndSwap(tenant,0,body)),"stale");
 ok((await s.read(tenant)).state.courses.length===1,"updated");
 await deny(()=>s.compareAndSwap(tenant,1,{...body,organizationId:"recOther"}));
 await deny(()=>s.compareAndSwap(tenant,1,{...body,orders:[{id:"payment"}]}));
 ok((await s.readGrant(tenant,"recMember")).role==="student","grant");
 ok(await s.readGrant(tenant,"recOther")===null,"no grant");
 actual="other";await deny(()=>s.read(tenant));
 ok(released===7&&rollbacks===1,"cleanup");return n
}
console.log('Academy hosted preview contract:',await tests(assertPreviewIdentity,resolveClassActor,createHostedClassStore));
