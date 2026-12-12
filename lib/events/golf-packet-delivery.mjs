import {createHash,randomUUID} from 'node:crypto';
import {buildGolfRoster} from './golf-profile.mjs';
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
/** Scheduler notifies the organizer once, and the protected portal produces
 * the latest paid-only packet on download. No PII or attachment in the email.
 * A durable lease plus provider idempotency key protects retries. */
export async function processGolfPacket({store,scope,clock,slots,publishAt,recipient,portalUrl,send}){
 if(!Number.isSafeInteger(publishAt)||typeof send!=='function'||typeof recipient!=='string'||!/^\S+@\S+\.\S+$/.test(recipient))throw Error('approved packet delivery configuration required');
 const url=new URL(portalUrl);if(url.protocol!=='https:'||url.username||url.password)throw Error('trusted portal URL required');
 let claimed=null;
 const token=randomUUID();
 for(let n=0;n<8;n++){
  const s=await store.read(scope),now=clock();
  if(!s||s.config.tenantId!==scope.tenantId||s.config.eventId!==scope.eventId)throw Error('scope mismatch');
  if(publishAt>s.config.startsAt||publishAt<s.config.closesAt||now<publishAt)return {status:'not_due'};
  if(now<s.lastAt)throw Error('stale clock');
  const previous=s.golfPacketDelivery;
  if(previous?.status==='accepted'||previous?.status==='review')return {status:previous.status};
  if(previous?.status==='leased'&&previous.leaseUntil>now||previous?.retryAt>now)return {status:'busy'};
  const createdAt=previous?.createdAt??now;
  const report=buildGolfRoster(s,scope,slots);
  const next=structuredClone(s);
  if(now-createdAt>=20*3600000){next.golfPacketDelivery={status:'review',createdAt,reason:'delivery_window_elapsed'};}
  else{
   const payload=previous?.payload??{to:recipient,subject:'Tournament packet is available',text:'The latest paid-player team list and check-in roster can be downloaded from the secure organizer portal: '+url.href+'\nAt scheduling: '+report.paidParticipants+' paid players; '+report.unpaired.length+' unpaired; '+report.unassignedTeams+' teams without a starting slot.',idempotencyKey:'ea-golf-packet-'+digest([scope,publishAt])};
   next.golfPacketDelivery={status:'leased',createdAt,token,leaseUntil:now+120000,payload};
  }
  next.version++;next.lastAt=now;
  if(await store.compareAndSwap(scope,s.version,next)){
   if(next.golfPacketDelivery.status==='review')return {status:'review'};
   claimed=next.golfPacketDelivery;break;
  }
 }
 if(!claimed)throw Error('packet claim contention');
 let accepted;
 try{accepted=await send(claimed.payload);if(typeof accepted?.id!=='string'||!accepted.id)throw Error('provider acceptance missing');}catch{accepted=null;}
 for(let n=0;n<8;n++){
  const s=await store.read(scope),now=clock();
  if(s.golfPacketDelivery?.token!==token||now>=s.golfPacketDelivery.leaseUntil)throw Error('packet lease lost');
  const next=structuredClone(s);
  next.golfPacketDelivery=accepted?{status:'accepted',createdAt:claimed.createdAt,providerReceipt:accepted.id}:{status:'pending',createdAt:claimed.createdAt,retryAt:now+120000,payload:claimed.payload};
  next.version++;next.lastAt=now;
  if(await store.compareAndSwap(scope,s.version,next))return {status:next.golfPacketDelivery.status};
 }
 throw Error('packet completion contention');
}
