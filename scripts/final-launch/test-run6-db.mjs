// Local disposable database only. No Stripe network calls or evidence signatures.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {resolveOfferingWorkflow} from '../../lib/ea-storefront/workflow.ts';
import {restoreDelivery} from '../../lib/run6/recovery.mjs';
import {connectLogo} from '../../lib/run6/connect.mjs';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import pg from 'pg';
import {reservation} from '../../lib/run6/booking.mjs';
import {checkout,webhook,sandbox} from '../../lib/run6/checkout.mjs';
import {hash,orgFor} from '../../lib/run6/scope.mjs';
assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.EA_RUN6_LOCAL_DB,'disposable');
const pool=new pg.Pool({host:'127.0.0.1',max:12});
async function query(actor,sql,args){
 const c=await pool.connect();
 try{
  await c.query('begin');await c.query('set local role ea_legal_runtime');
  await c.query("select set_config('ea_legal.organization_id',$1,true),set_config('ea_legal.subject',$2,true)",[actor.organizationId,actor.subject]);
  const result=await c.query(sql,args);await c.query('commit');return result;
 }catch(e){await c.query('rollback');throw e}finally{c.release()}
}
try{
 const actor={organizationId:orgFor('alpha'),subject:randomUUID()},beta={...actor,organizationId:orgFor('beta')};
 const slot={action:'reserve',resource:randomUUID(),start:'2030-01-01T10:00:00.000Z',end:'2030-01-01T11:00:00.000Z',requestId:randomUUID()};
 const book=(body,who=actor)=>reservation(query,who,body);
 const rows=await Promise.all(Array.from({length:10},()=>book({...slot,requestId:randomUUID()})));
 assert.equal(rows.filter(x=>x.status===201).length,1);
 assert.equal(rows.filter(x=>x.status===409).length,9);
 const winner=await rows.find(x=>x.status===201).json();slot.requestId=winner.requestId;
 assert.equal((await book(slot)).status,200);
 assert.equal((await book({...slot,end:'2030-01-01T12:00:00.000Z'})).status,409);
 assert.equal((await book({...slot,action:'read'},beta)).status,404);
 assert.equal((await book(slot,beta)).status,201);
 assert.equal((await book({...slot,resource:randomUUID(),requestId:randomUUID()})).status,201);
 assert.equal((await book({...slot,start:slot.end,end:'2030-01-01T12:00:00.000Z',requestId:randomUUID()})).status,201);
 assert.equal((await book({...slot,action:'cancel'})).status,200);
 assert.equal((await book({...slot,action:'read'})).status,404);
 const simultaneous=await Promise.all(Array.from({length:6},()=>book(slot)));
 assert.deepEqual(simultaneous.map(x=>x.status).sort(),[200,200,200,200,200,201]);
 console.log('PostgreSQL reservations: contention, 409, replay, adjacency, separation and cancellation passed');
 const png=await sharp({create:{width:32,height:32,channels:3,background:'#246a52'}}).png().toBuffer();
 const qrScope={marker:randomUUID(),tenant:'alpha',release:{origin:'https://example.invalid',deployment:'dpl_fixture'},
  destination:'https://example.invalid/portal/ea-factory-preview-alpha/connect',logoHash:createHash('sha256').update(png).digest('hex')};
 const qr=async(action,who=actor)=>connectLogo(query,who,qrScope,{action,png:png.toString('base64')});
 const first=await (await qr('attach')).json();assert.equal(first.decoded,qrScope.destination);assert(first.logoHash);
 assert.equal((await qr('read',beta)).status,404);
 assert.equal((await (await qr('read')).json()).logoHash,first.logoHash);
 assert.equal((await (await qr('remove')).json()).logoHash,null);
 assert.equal((await (await qr('attach')).json()).logoHash,first.logoHash);
 assert.equal((await (await qr('cleanup')).json()).removed,1);assert.equal((await qr('read')).status,404);
 console.log('Connect PNG attach, decode, foreign denial, removal, restoration and cleanup passed');
 const requestId=randomUUID(),offering='brand-identity',amount=100;
 const release={origin:'https://example.invalid',deployment:'dpl_fixture'};
 Object.assign(process.env,{VERCEL:'1',VERCEL_ENV:'preview',EA_FACTORY_PREVIEW_STORAGE:'1',
 EA_FACTORY_PREVIEW_TENANT_MAP_JSON:JSON.stringify({[actor.organizationId]:'org_preview_alpha-fixture'}),
 EA_STOREFRONT_PACKAGE_KEY:randomBytes(32).toString('hex')});
 const inputs=resolveOfferingWorkflow(offering).requiredInputs.map((label,i)=>({label,value:['Run Six Studio','Private ceramics workshop','Green #326456'][i]}));
 const scope={inputsHash:hash(inputs),privateDispatch:true,tenant:'alpha',marker:'ea653-fixture',checkout:'approved-test-only',release,orderHash:hash([requestId,offering,amount]),refund:true};
 const id='cs_test_'+requestId,intent='pi_'+requestId;
 let session;
 const transport={checkout:{sessions:{create:async data=>(session={id,metadata:data.metadata,currency:'usd',amount_total:amount,livemode:false,url:'https://checkout.stripe.com/c/pay/'+id}),retrieve:async()=>session}},
 refunds:{create:async()=>({payment_intent:intent,amount,currency:'usd',status:'succeeded',id:'re_'+requestId})}};
 const call=action=>checkout(query,actor,scope,{action,requestId,offering,amount,inputs},transport);
 assert.equal((await call('checkout')).status,200);
 assert.equal((await call('access')).status,403);
 process.env.EA_RUN6_STRIPE_TEST_KEY='sk_live_invalid';assert.throws(()=>sandbox());
 process.env.EA_RUN6_STRIPE_TEST_KEY='sk_test_fixture';
 const stripe=sandbox(),secret='whsec_'+randomBytes(16).toString('hex');
 process.env.EA_RUN6_STRIPE_WEBHOOK_SECRET=secret;
 const payload=JSON.stringify({id:'evt_'+requestId,type:'checkout.session.completed',livemode:false,data:{object:{...session,mode:'payment',payment_status:'paid',payment_intent:intent,client_reference_id:requestId}}});
 const sig=stripe.webhooks.generateTestHeaderString({payload,secret});
 await assert.rejects(webhook(query,stripe,release,payload+' ',sig));
 // Account-wide unrelated checkout events must acknowledge only after signature and mode checks.
 const unrelated=JSON.parse(payload);
 unrelated.data.object.metadata={};
 unrelated.data.object.client_reference_id=null;
 const noQuery=()=>assert.fail('Unrelated or invalid event reached order store');
 const signedEvent=async event=>{
  const raw=JSON.stringify(event);
  return webhook(noQuery,stripe,release,raw,stripe.webhooks.generateTestHeaderString({payload:raw,secret}));
 };
 const ignored=await signedEvent(unrelated);
 assert.equal(ignored.status,200);
 assert.deepEqual(await ignored.json(),{ignored:true,reason:'unrelated-checkout'});
 await assert.rejects(webhook(noQuery,stripe,release,JSON.stringify(unrelated),sig));
 await assert.rejects(signedEvent({...unrelated,livemode:true}));
 await assert.rejects(signedEvent({...unrelated,data:{object:{...unrelated.data.object,livemode:true}}}));
 await assert.rejects(signedEvent({...unrelated,data:{object:{...unrelated.data.object,metadata:{marker:'ea653-incomplete'}}}}));
 console.log('Signed unrelated sandbox checkout acknowledged without storage; malformed Run 6 and live events denied');
 const deliver=()=>webhook(query,stripe,release,payload,sig).then(r=>r.json());
 assert.equal((await Promise.all([deliver(),deliver()])).filter(x=>x.replay).length,1);
 assert.equal((await call('access')).status,200);
 const delivered=await (await call('delivery')).json();
 assert(delivered.files.length&&delivered.welcome.includes(requestId));
 assert.equal((await (await call('delivery')).json()).sha256,delivered.sha256);
 const recovery=await (await restoreDelivery(pool,actor,{...scope,requestId,target:'disposable-preview',artifactHash:delivered.sha256},{action:'restore',requestId})).json();
 assert.equal(recovery.backupHash,recovery.rollbackHash);assert.notEqual(recovery.damagedHash,recovery.rollbackHash);
 assert(recovery.alert&&recovery.cleaned);
 console.log('Private Factory delivery, isolated restore, corruption rollback, second-connection notification and cleanup passed');
 assert.equal((await call('refund')).status,200);assert.equal((await deliver()).replay,true);assert.equal((await call('delivery')).status,403);
 assert.equal((await call('access')).status,403);
 console.log('PostgreSQL checkout state + Stripe SDK fixture: invalid signature, concurrent replay, refund and revocation passed');
}finally{await pool.end()}
