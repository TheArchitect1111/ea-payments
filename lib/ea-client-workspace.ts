import {createFinalFamily} from './bricks/final-family-engine';
import type {BrickTenant} from './bricks/durable';
import {createHash} from 'node:crypto';
const key='preview-review-request';
const request={key,title:'Review my fictional launch package',body:'Please review the fictional launch package and confirm the next steps.',visibility:'member' as const};
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export async function runClientWorkspace(tenant:BrickTenant,prior:Record<string,BrickTenant>,submit:boolean){
 const recordId='final-'+digest([tenant.organizationId,'update-hub',key]),indexId='final-index-'+digest([tenant.organizationId,'update-hub']);
 const records=JSON.parse(JSON.stringify(prior)) as Record<string,BrickTenant>;
 const check=(t:BrickTenant,id?:string)=>{if(t.organizationId!==tenant.organizationId||t.portalSlug!==tenant.portalSlug||id&&id!==recordId&&id!==indexId)throw Error('Workspace scope mismatch')};
 for(const [id,row] of Object.entries(records))check(row,id);
 const api=createFinalFamily({async admit(t,k){check(t);if(k!=='update-hub')throw Error('Module denied')},async read<T extends BrickTenant>(t:BrickTenant,id:string){check(t,id);return (records[id]??null) as T|null},async write<T extends BrickTenant>(t:BrickTenant,id:string,row:T){check(t,id);check(row,id);records[id]=row;return row}});
 if(submit)await api.saveFinal(tenant,'update-hub',request,'member');
 const rows=await api.listFinal(tenant,'update-hub','member');
 if(rows.length>1||rows.some(r=>r.key!==key||r.title!==request.title||r.body!==request.body||r.state!=='submitted'||r.visibility!=='member'))throw Error('Unexpected workspace receipt');
 return {records:JSON.parse(JSON.stringify(records)) as Record<string,BrickTenant>,receipt:rows[0]?{title:rows[0].title,state:rows[0].state}:null};
}
