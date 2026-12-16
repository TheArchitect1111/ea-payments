import {registerCommerce,readCommerceOrder} from '@/lib/bricks/commerce-family';
import {brickHash,readBrickRecord} from '@/lib/bricks/durable';
import {createWatchListItem,listWatchListItems,archiveWatchListItem} from '@/lib/simplifi-watch-list-store';
import {platformStoreConfigured} from '@/lib/platform-store';
import {listPortalFormSubmissions} from '@/lib/portal-forms/store';
import {saveContent,readContent} from '@/lib/bricks/content-family';
import {generateFinal,readFinal,transitionFinal} from '@/lib/bricks/final-family';
import {loadTenantInstall} from '@/lib/modules/tenant-install';

const missing=()=>Response.json({error:'Missing'},{status:404});
const conflict=()=>Response.json({error:'Conflict'},{status:409});
const ok=value=>Response.json(value,{headers:{'Cache-Control':'private, no-store'}});
export const modules=['simplifi','dashboard','events','intake','applications','member','discovery','pulse','amplifi','ctp','messaging','ask'];
export async function tenantOperation(tenant,scope,body,actor){
 const {module:id,marker}=scope;
 const {action}=body;
 const install=await loadTenantInstall(tenant.organizationId);
 if(!modules.includes(id)||install?.state!=='installed'||install.portalSlug!==tenant.portalSlug||!install.admitted.includes(id))return missing();
 const email=marker+'@example.invalid';
 switch(id){
 case 'simplifi':{
  if(!platformStoreConfigured())return missing();
  const matches=async()=> (await listWatchListItems(tenant.portalSlug,{status:'watching'}))
   .filter(x=>x.organizationId===tenant.organizationId&&x.portalSlug===tenant.portalSlug&&x.title===marker);
  let rows=await matches();
  if(rows.length>1)return conflict();
  if(action==='save'&&!rows.length){
   const item=await createWatchListItem(tenant.portalSlug,tenant.organizationId,{kind:'item',title:marker,url:scope.destination,source:'Run 6'});
   if(!item.id.startsWith('rec'))throw Error('Durable watch list required');
   rows=await matches();
  }
  if(!rows.length)return missing();
  const item=rows[0];if(item.url!==scope.destination||!item.id.startsWith('rec'))return conflict();
  if(action==='archive'){
   if(!await archiveWatchListItem(tenant.portalSlug,item.id)||(await matches()).length)throw Error('Archive failed');
   return ok({archived:true});
  }
  if(!['save','read'].includes(action))return missing();
  return ok({id:item.id,status:item.status,url:item.url});
 }
 case 'events':{
  const key=brickHash([tenant.organizationId,'events',email+':'+scope.offerId]);
  const current=await readBrickRecord(tenant,'commerce-order-'+key);
  if(action==='read')return current?ok({id:current.id,offerId:current.offerId}):missing();
  if(action!=='register'||current)return conflict();
  const created=await registerCommerce(tenant,'events',{email,name:marker,offerId:scope.offerId});
  const saved=await readCommerceOrder(tenant,created.id);
  if(saved.id!==key||saved.email!==email||saved.kind!=='events')throw Error('Registration mismatch');
  return ok({id:saved.id,offerId:saved.offerId});
 }
 case 'intake':case 'applications':{
  if(action!=='read'||!platformStoreConfigured())return missing();
  const kind=id==='intake'?'intake':'application';
  const rows=(await listPortalFormSubmissions(tenant.portalSlug,{kind,email})).filter(x=>x.email===email&&x.portalSlug===tenant.portalSlug&&x.kind===kind);
  if(!rows.length)return missing();
  if(rows.length!==1)return conflict();
  const row=rows[0];
  return ok({id:row.id,status:row.status,consent:row.payload?.consent===true,updatedAt:row.updatedAt});
 }
 case 'member':{
  if(action!=='access')return missing();
  const key='member-grant-'+brickHash([tenant.organizationId,'member',marker]);
  const grant=await readBrickRecord(tenant,key);
  if(!grant||grant.email!==email||grant.memberId!==marker||grant.enabled!==true)return Response.json({error:'Denied'},{status:403});
  return ok({marker,requestId:grant.requestId});
 }
 case 'discovery':{
  if(action!=='read')return missing();
  const key=brickHash([tenant.organizationId,actor.email.trim().toLowerCase(),scope.assessmentId]);
  const row=await readBrickRecord(tenant,'discovery-submission-'+key);
  if(!row||row.input.name!==marker||row.email!==actor.email.trim().toLowerCase())return missing();
  return ok({id:key,analysis:row.analysis,confirmationSent:row.confirmationSent});
 }
 case 'dashboard':{
  if(action==='save'){
   if(!Array.isArray(body.widgets)||!body.widgets.length||!body.widgets.every(x=>typeof x==='string'&&/^[a-z0-9-]{1,60}$/.test(x))||new Set(body.widgets).size!==body.widgets.length)return conflict();
   await saveContent(tenant,'dashboard',{key:marker,title:marker,visibility:'member',body:JSON.stringify(body.widgets)},'staff');
  }else if(action!=='read')return missing();
  const row=await readContent(tenant,'dashboard',marker,'staff');
  return ok({id:row.id,widgets:JSON.parse(row.body)});
 }
 case 'pulse':case 'amplifi':case 'ctp':case 'messaging':case 'ask':{
  if(action==='generate'&&['pulse','amplifi'].includes(id)){
   await generateFinal(tenant,id,{key:marker,title:marker,sourceText:body.source},'staff');
  }else if(action==='advance'&&id==='ctp'){
   const current=await readFinal(tenant,id,marker,'staff');
   if(!['in_progress','completed'].includes(body.state))return conflict();
   if(current.state!==body.state){
    if(current.state!==(body.state==='completed'?'in_progress':'ready'))return conflict();
    await transitionFinal(tenant,id,marker,{state:body.state,progress:body.state==='completed'?100:50},'staff');
   }
  }else if(action==='respond'&&['messaging','ask'].includes(id)){
   const current=await readFinal(tenant,id,marker,'staff');
   if(current.state==='submitted')await transitionFinal(tenant,id,marker,{state:'delivered'},'staff');
   if(current.state==='responded'&&current.reply!==body.reply)return conflict();
   await transitionFinal(tenant,id,marker,{state:'responded',reply:body.reply},'staff');
  }else if(action!=='read')return missing();
  const row=await readFinal(tenant,id,marker,'staff');
  return ok({id:row.id,state:row.state,progress:row.progress,source:row.source,replyHash:row.reply?brickHash(row.reply):null});
 }
 default:return missing();
 }
}
