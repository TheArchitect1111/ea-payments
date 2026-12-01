import { randomUUID } from 'node:crypto';
import { qrFeatureEnabled, previewOrigin, resolvePreviewOrganization, transaction, withSignedTransaction } from './preview-db.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields='id,client_name,label,destination,logo,active,revision,scans,updated_at';
export {qrFeatureEnabled,previewOrigin};
export function actorFromAdmin(user){
 if(!['owner','admin'].includes(String(user.role).toLowerCase())||!user.email||!user.orgId)throw Error('Admin scope denied');
 return {tenantId:resolvePreviewOrganization(user.orgId),ownerId:user.email.toLowerCase(),active:true,admitted:true};
}
export async function listCampaigns(actor){
 return withSignedTransaction(actor,async db=>(await db.query('select '+fields+' from ea_factory_preview.qr_campaigns order by updated_at desc limit 100')).rows);
}
export async function saveCampaign(actor,input){
 return withSignedTransaction(actor,async db=>{
  if(!input.id){
   const r=await db.query('insert into ea_factory_preview.qr_campaigns(id,organization_id,owner_email,client_name,label,destination,logo,active) values($1,$2,$3,$4,$5,$6,$7,$8) returning '+fields,[randomUUID(),actor.tenantId,actor.ownerId,input.clientName,input.label,input.destination,input.logo,input.active]);return r.rows[0];
  }
  if(!uuid.test(input.id)||!Number.isSafeInteger(input.revision)||input.revision<1)throw Error('Invalid revision');
  const r=await db.query('update ea_factory_preview.qr_campaigns set client_name=$3,label=$4,destination=$5,logo=$6,active=$7,revision=revision+1,updated_at=now() where id=$1 and revision=$2 returning '+fields,[input.id,input.revision,input.clientName,input.label,input.destination,input.logo,input.active]);
  if(!r.rows[0])throw Error('Campaign unavailable or revision conflict');return r.rows[0];
 });
}
export async function resolveCampaign(id){
 if(!qrFeatureEnabled()||!uuid.test(id))return null;
 return transaction(async db=>(await db.query('select ea_factory_preview.qr_redirect($1::uuid) as destination',[id])).rows[0]?.destination??null);
}
