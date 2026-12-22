'use strict';
const {createHash}=require('node:crypto');
const DPL=/^dpl_[A-Za-z0-9]{20,40}$/;
const SHA=/^[a-f0-9]{64}$/;
const ID=/^[a-z0-9_-]{1,80}$/;
const hold=()=>Object.freeze({status:'HOLD',providerCalls:0,deliveryEnabled:false});
const state='STAGED_NO_DELIVERY';
// An unmounted contract. The injected store must atomically compare the current,
// authorized occurrence version and create-or-read an immutable unique receipt.
function createCtpReminderPreviewStage({exact,readVerifiedOccurrence,stageOrRead,readReceipt}={}){
 if(!exact||!Object.isFrozen(exact)||exact.environment!=='preview'||!DPL.test(exact.deploymentId??'')||
    !SHA.test(exact.buildDigest??'')||!ID.test(exact.tenantId??'')||exact.deliveryEnabled!==false||
    ![readVerifiedOccurrence,stageOrRead,readReceipt].every(k=>typeof k==='function'))return async()=>hold();
 return async trustedSession=>{
   try{
     const r=await readVerifiedOccurrence(trustedSession,exact);
     if(r?.source!=='verified-current-synthetic-ctp-occurrence'||r.deploymentId!==exact.deploymentId||
       r.buildDigest!==exact.buildDigest||r.tenantId!==exact.tenantId||r.authorized!==true||r.synthetic!==true||
       r.deliveryEnabled!==false||!ID.test(r.occurrenceId??'')||!ID.test(r.submissionId??'')||
       !Number.isSafeInteger(r.version)||r.version<1||!Number.isSafeInteger(r.scheduledAt)||r.scheduledAt<1)return hold();
     const f={tenantId:r.tenantId,submissionId:r.submissionId,occurrenceId:r.occurrenceId};
     const key='ctp-review-reminder/'+createHash('sha256').update(JSON.stringify(f)).digest('hex');
     const claim=Object.freeze({...f,key,deploymentId:r.deploymentId,buildDigest:r.buildDigest,
       expectedVersion:r.version,scheduledAt:r.scheduledAt,deliveryEnabled:false});
     let receipt;try{receipt=await stageOrRead(claim);}catch{
       // Unknown outcome: verify durable scope-bound readback, do not repeat the write.
       receipt=await readReceipt(claim);
     }
     if(receipt?.status!==state||receipt.key!==key||receipt.tenantId!==f.tenantId||
        receipt.deploymentId!==claim.deploymentId||receipt.buildDigest!==claim.buildDigest||
        receipt.occurrenceId!==f.occurrenceId||receipt.submissionId!==f.submissionId||
        receipt.version!==claim.expectedVersion||receipt.scheduledAt!==claim.scheduledAt||
        receipt.providerCalls!==0||receipt.deliveryEnabled!==false)return hold();
     return Object.freeze({status:state,key,providerCalls:0,deliveryEnabled:false});
   }catch{return hold();}
 };
}
module.exports={createCtpReminderPreviewStage};
