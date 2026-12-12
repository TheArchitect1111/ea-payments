import {createHash,randomUUID} from 'node:crypto';
import {buildGolfRoster} from './golf-profile.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function golfExceptions(state,scope,slots,now,publishAt){
 if(state?.config?.tenantId!==scope.tenantId||state.config.eventId!==scope.eventId)throw Error('scope mismatch');
 const report=buildGolfRoster(state,scope,slots);
 const counts={paymentReadback:state.orders.filter(o=>o.checkoutProblem&&!o.paymentReference).length,refundReview:state.orders.filter(o=>o.refundProblem).length+state.outbox.filter(j=>j.status==='review'&&['refund_requested','refund_review'].includes(j.type)).length,notificationReview:state.outbox.filter(j=>j.status==='review'&&!['refund_requested','refund_review'].includes(j.type)).length,packetReview:state.golfPacketDelivery?.status==='review'?1:0,unpaired:now>=publishAt?report.unpaired.length:0,unassigned:now>=publishAt?report.unassignedTeams:0};
 return {counts,needsAttention:Object.values(counts).some(n=>n>0)};
}
/** Once per UTC day at most, to approved EA operations mailbox. No attendee PII. */
export async function processGolfExceptionDigest({store,scope,clock,slots,publishAt,recipient,portalUrl,send}){
 const link=new URL(portalUrl);
 if(link.protocol!=='https:'||link.username||link.password||typeof recipient!=='string'||!/^\S+@\S+\.\S+$/.test(recipient)||typeof send!=='function')throw Error('approved exception destination required');
 const token=randomUUID();let claimed;
 for(let i=0;i<8;i++){
  const s=await store.read(scope),now=clock(),day=Math.floor(now/86400000);
  if(now<s.lastAt)throw Error('stale clock');
  const e=golfExceptions(s,scope,slots,now,publishAt),p=s.golfExceptionDigest;
  if(!e.needsAttention)return {status:'clear'};
  if(p?.status==='leased'&&p.leaseUntil>now)return {status:'busy'};
  if(p?.day===day&&['accepted','review'].includes(p.status))return {status:p.status};
  if(p?.retryAt>now)return {status:'busy'};
  // Never regenerate a different payload with an uncertain same-day idempotency key.
  if(p?.day===day&&['leased','pending'].includes(p.status)&&now-p.createdAt>=20*3600000){
   const next=structuredClone(s);next.golfExceptionDigest={day,createdAt:p.createdAt,status:'review'};next.version++;next.lastAt=now;
   if(await store.compareAndSwap(scope,s.version,next))return {status:'review'};continue;
  }
  const retry=p&&['leased','pending'].includes(p.status)&&now-p.createdAt<20*3600000;
  const next=structuredClone(s);
  const payload=retry?p.payload:{to:recipient,subject:'EA event exceptions require review',text:'Automated tournament exception summary.\n'+Object.entries(e.counts).map(([k,v])=>k+': '+v).join('\n')+'\nAuthorized organizer portal: '+link.href,idempotencyKey:'ea-golf-exceptions-'+hash([scope,day])};
  next.golfExceptionDigest={day:retry?p.day:day,createdAt:retry?p.createdAt:now,status:'leased',token,leaseUntil:now+120000,payload};
  next.version++;next.lastAt=now;
  if(await store.compareAndSwap(scope,s.version,next)){claimed=next.golfExceptionDigest;break;}
 }
 if(!claimed)throw Error('exception claim contention');
 let receipt;try{const r=await send(claimed.payload);if(typeof r?.id!=='string'||!r.id)throw Error('provider acceptance required');receipt=r.id;}catch{}
 for(let i=0;i<8;i++){
  const s=await store.read(scope),now=clock();
  if(s.golfExceptionDigest?.token!==token||now>=s.golfExceptionDigest.leaseUntil)throw Error('exception lease lost');
  const next=structuredClone(s),base={day:claimed.day,createdAt:claimed.createdAt};
  next.golfExceptionDigest=receipt?{...base,status:'accepted',providerReceipt:receipt}:now+120000-claimed.createdAt>=20*3600000?{...base,status:'review'}:{...base,status:'pending',payload:claimed.payload,retryAt:now+120000};
  next.version++;next.lastAt=now;
  if(await store.compareAndSwap(scope,s.version,next))return {status:next.golfExceptionDigest.status};
 }
 throw Error('exception completion contention');
}
