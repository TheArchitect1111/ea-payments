import {authorize} from '../../lib/run6/scope.mjs';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {admit,api} from './run6-lifecycle.mjs';
import {contractFor} from './release-target.mjs';
import {execute,select,digest} from '../../lib/ea-principal/closure.mjs';
const release=contractFor('653').release;
export const offerings=JSON.parse(readFileSync(new URL('../../config/ea-storefront-catalog.json',import.meta.url))).products.map(p=>p.slug);
assert.equal(new Set(offerings).size,22);assert.equal(offerings.length,22);
const sha=b=>createHash('sha256').update(b).digest('hex');
export function checkPayment(p){
 assert.equal(p.livemode,false);assert.equal(p.currency,p.refund.currency);
 assert(Number.isSafeInteger(p.amount)&&p.amount>0);assert.equal(p.amount,p.refund.amount);
 assert.equal(p.refund.payment,p.id);assert(p.id&&p.event.id&&p.event.signatureVerified===true);
 assert.equal(p.event.payment,p.id);assert.equal(p.replay.eventId,p.event.id);
 assert.equal(p.replay.fulfillments,1);assert.equal(p.entitlementsBeforeRefund,1);
 assert.equal(p.refund.status,'succeeded');assert.equal(p.entitlementsAfterRefund,0);
 assert([403,404].includes(p.failedPaymentAccess));assert([403,404].includes(p.revokedAccess));
}
export function checkDelivery(d){
 assert(d.orderId&&d.maintenanceId&&d.private===true&&d.publishedExternally===false);
 assert.equal(sha(d.approvedAsset),d.approvedHash);assert.equal(sha(d.clientBytes),d.sealedHash);
 assert.equal(sha(d.recoveredBytes),d.sealedHash);assert(d.welcomeKitId&&d.interruptionId);
 assert(d.personalizationMarker&&d.manifest.includes(d.personalizationMarker));
 assert(Number.isSafeInteger(d.costMinor)&&d.costMinor>=0);
 assert(Number.isSafeInteger(d.interventions)&&d.interventions>=0);
}
export function checkRecovery(v){
 assert.deepEqual(v.release,release);assert.equal(v.target,'disposable-preview');
 assert(v.backupId&&v.restoreId&&v.rollbackId&&v.alertId&&v.maintenanceId);
 assert.equal(sha(v.restored),v.backupHash);assert.equal(sha(v.afterRollback),v.beforeHash);
 assert.notEqual(sha(v.beforeRollback),v.beforeHash);
 assert.equal(v.alertId,v.delivery.alertId);assert(v.delivery.receiptId);
 assert(Date.parse(v.delivery.receivedAt)>=Date.parse(v.alertAt));
 for(const name of ['delivery-maintenance','principal-health-monitor']){
  const rows=v.scheduler.filter(x=>x.job===name);assert(rows.length>0);
  assert(rows.every(x=>x.id&&x.status==='success'&&x.deployment===release.deployment));
 }
 // Existing independent denial receipt only. Never send a production probe.
 assert(v.denial.receiptId&&v.denial.environment==='production'&&v.denial.status===404);
 assert.equal(v.cleaned,true);
}
export async function order({writer,reader,foreign,tenant,authorization,body}){
 const scope=authorize(authorization,'commercial',release);
 assert.deepEqual(scope.release,release);assert.equal(scope.tenant,tenant);
 assert.equal(scope.disposable,true);assert.equal(scope.privateDispatch,true);
 assert.equal(scope.approved[body.slug],digest(body));assert(offerings.includes(body.slug));
 assert(!['qr','digital-card'].includes(body.slug));assert.equal(new Set([writer,reader,foreign]).size,3);
 await Promise.all([admit(writer,tenant,'owner'),admit(reader,tenant,'owner'),admit(foreign,tenant==='alpha'?'beta':'alpha','owner')]);
 const path='/api/ea-storefront/orders';
 const post=async data=>(await api(writer,path,data,[200,201])).value;
 const a=await post(body);assert.equal(a.paymentTaken,false);assert(a.order.id);
 assert.equal(a.order.offering,body.slug);
 const again=await post(body);assert.equal(again.order.id,a.order.id);assert.equal(again.paymentTaken,false);
 await api(writer,path,{...body,answers:[]},[400]);
 const lookup=async ctx=>(await api(ctx,path)).value.orders.filter(o=>o.id===a.order.id);
 assert.equal((await lookup(foreign)).length,0);
 for(let i=0;i<12;i++){
  const rows=await lookup(reader);assert.equal(rows.length,1);
  const row=rows[0];assert.equal(row.offering,body.slug);
  if(row.status==='dispatched'&&row.dispatch_reference)return row;
  if(i<11)await wait(2500);
 }
 throw Error('dispatch not confirmed');
}
export async function commercial({authorization,inputs,contexts,providers,out}){
 const scope=authorize(authorization,'commercial',release);
 assert.deepEqual(scope.release,release);assert.equal(scope.disposable,true);
 assert.equal(scope.privateDispatch,true);assert.equal(scope.tenant,contexts.tenant);
 const dir=join(out,randomUUID());mkdirSync(dir,{recursive:true});
 const pending=Object.keys(scope.approved);assert(pending.length&&pending.every(id=>offerings.includes(id)));
 const tasks=offerings.filter(id=>pending.includes(id)).map(id=>({id,inputs:[id]}));
 const plan=select(tasks,{fingerprint:id=>digest(inputs[id]??null),context:release});
 return execute(plan,{checkpoint:rows=>writeFileSync(join(dir,Object.keys(rows).length+'.json'),
  JSON.stringify({release,tenant:scope.tenant,rows,certificationCredit:0}),{flag:'wx',mode:0o600}),
 run:async({id})=>{
  authorize(authorization,'commercial',release);
  const body=structuredClone(inputs[id]);assert.equal(body.slug,id);assert.equal(scope.approved[id],digest(body));
  for(const k of ['cleanup','absent','delivery'])assert.equal(typeof providers[k],'function');
  assert.equal(await providers.absent(body),true);
  try{
   let row;
   if(id==='qr'){
    const url=new URL('/api/ea-storefront/qr',release.origin);url.searchParams.set('url',body.destination);
    await admit(contexts.writer,scope.tenant,'owner');
    const res=await contexts.writer.request.get(url.href,{maxRedirects:0});
    try{assert.equal(res.status(),200);const bytes=await res.body();
     assert.equal(await providers.decode(bytes),body.destination);row={id:sha(bytes)};
    }finally{await res.dispose()}
   }else if(id==='digital-card'){
    row=await providers.privateCard(body);assert(row.id&&row.private===true&&row.logoHash===body.logoHash);
   }else row=await order({...contexts,authorization,body});
   const d=await providers.delivery(row);assert.equal(d.orderId,row.id);checkDelivery(d);
   return {status:'PASS',source:digest([id,row.id,d.sealedHash,d.maintenanceId])};
  }finally{await providers.cleanup(body);assert.equal(await providers.absent(body),true)}
 }});
}
export async function payment(authorization,provider){
 const scope=authorize(authorization,'payment',release);
 assert.deepEqual(scope.release,release);assert.equal(scope.checkout,'approved-test-only');
 assert.equal(scope.disposable,true);assert.equal(await provider.mode(),'test');
 assert.equal(typeof provider.cleanup,'function');
 try{
  const payment=await provider.testPayment(scope);assert.equal(payment.livemode,false);
  const event=await provider.signedEvent(payment);
  const replay=await provider.replay(event);
  const entitlementsBeforeRefund=await provider.count(payment);
  const failedPaymentAccess=await provider.failedPaymentDenial(scope);
  const refund=await provider.refund(payment);
  const entitlementsAfterRefund=await provider.count(payment);
  const revokedAccess=await provider.access(payment);
  const receipt={...payment,event,replay,entitlementsBeforeRefund,failedPaymentAccess,refund,entitlementsAfterRefund,revokedAccess};
  checkPayment(receipt);return digest(receipt);
 }finally{await provider.cleanup(scope)}
}
export async function recovery(authorization,provider){
 const scope=authorize(authorization,'recovery',release);
 assert.deepEqual(scope.release,release);assert.equal(scope.target,'disposable-preview');
 assert.equal(typeof provider.cleanup,'function');
 const backup=await provider.backup(scope);
 let observation;
 try{
  const restore=await provider.restore(backup);
  const rollback=await provider.rollback(scope);
  const alert=await provider.alert(scope);
  const delivery=await provider.delivery(alert.alertId);
  const scheduler=await provider.scheduler(scope);
  const maintenanceId=await provider.maintenance(scope);
  observation={...backup,...restore,...rollback,...alert,delivery,scheduler,maintenanceId,denial:scope.denial};
 }finally{await provider.cleanup(scope)}
 const receipt={...observation,release,target:scope.target,cleaned:await provider.absent(scope)};
 checkRecovery(receipt);return digest(receipt);
}
export async function acquisition(authorization,provider){
 const scope=authorize(authorization,'acquisition',release);
 assert.deepEqual(scope.release,release);assert.equal(scope.disposable,true);
 assert.equal(scope.externalDelivery,false);assert.equal(scope.sinkOnly,true);
 assert(['alpha','beta'].includes(scope.tenant));assert(scope.marker&&scope.logoHash&&scope.destination);
 assert.equal(typeof provider.cleanup,'function');assert.equal(typeof provider.absent,'function');
 assert.equal(await provider.absent(scope),true);
 try{
  const landing=await provider.landing(scope);assert.equal(landing.public,false);
  assert.equal(landing.cta,scope.destination);
  const card=await provider.privateCard(scope);assert.equal(card.private,true);assert(card.id);
  const logo=await provider.attachLogo(card,scope);assert.equal(sha(logo),scope.logoHash);
  const qr=await provider.qr(card);assert.equal(await provider.decode(qr),scope.destination);
  await provider.removeLogo(card);assert.equal(await provider.readLogo(card),null);
  await provider.attachLogo(card,scope);assert.equal(sha(await provider.readLogo(card)),scope.logoHash);
  const lead=await provider.intake(scope);assert.equal(lead.consent,true);assert(lead.id);
  assert.equal((await provider.intake(scope)).id,lead.id);
  const contact=await provider.secondSession(lead.id);
  assert.equal(contact.tenant,scope.tenant);assert.equal(contact.marker,scope.marker);
  assert.equal(contact.cardId,card.id);assert.equal(contact.matches,1);
  assert([403,404].includes(await provider.foreignStatus(lead.id)));
  return digest([lead.id,card.id,sha(qr),contact.marker]);
 }finally{await provider.cleanup(scope);assert.equal(await provider.absent(scope),true)}
}
