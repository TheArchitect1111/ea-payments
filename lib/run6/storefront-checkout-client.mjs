import {STANDING_KIND,selectStandingScope} from './standing-sandbox-policy.mjs';
// Client validation only. The server verifies signatures, identity, membership and exact scope.
export function readCheckoutScope(envelope,release,offering,now=Date.now()){
 if(!envelope||typeof envelope.payload!=='string'||typeof envelope.signature!=='string'||! /^[A-Za-z0-9_-]+$/.test(envelope.payload)||! /^[A-Za-z0-9_-]+$/.test(envelope.signature)||envelope.payload.length>1000000||envelope.signature.length>200)throw Error('Invalid authorization');
 const bytes=Uint8Array.from(atob(envelope.payload.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 const payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 const s=payload.kind===STANDING_KIND?selectStandingScope(payload,envelope.requestId,release,now):payload,o=s.order;
 if(s.scope!=='653-disposable-preview'||s.lane!=='payment'||s.checkout!=='approved-test-only'||s.disposable!==true||s.production!==false||s.externalDelivery!==false||s.sinkOnly!==true||s.privateDispatch!==true||s.refund!==true||!['alpha','beta'].includes(s.tenant)||typeof s.operator!=='string'||!s.operator.trim()||typeof s.approver!=='string'||!s.approver.trim()||s.operator.trim().toLowerCase()===s.approver.trim().toLowerCase()||!(Date.parse(s.expires)>now)||!/^ea653-[a-z0-9-]{8,60}$/.test(s.marker)||! /^[a-f0-9]{64}$/.test(s.subjectHash)||!s.release||! /^[a-f0-9]{40}$/.test(s.release.tree)||!['origin','commit','branch','deployment'].every(k=>s.release[k]===release[k])||!o||o.offering!==offering||['qr','digital-card'].includes(offering)||! /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(o.requestId)||!Number.isSafeInteger(o.amount)||o.amount<50||o.amount>500||!Array.isArray(o.inputs)||!Array.isArray(s.requests)||!s.requests.every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))throw Error('Scope mismatch');
 return s;
}
export function checkoutBody(s,action){
 if(!['checkout','status','delivery','refund'].includes(action))throw Error('Unsupported action');
 const {requestId,offering,amount,inputs}=s.order;
 return action==='checkout'?{requestId,offering,amount,action,inputs}:{requestId,offering,amount,action};
}
export async function approvedCheckoutBody(s,action){
 const body=checkoutBody(s,action);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body)))),n=>n.toString(16).padStart(2,'0')).join('');
 if(!s.requests.includes(digest))throw Error('Unapproved action');
 return body;
}
export function stripeTestUrl(value){
 if(typeof value!=='string')throw Error('Checkout link missing');
 const url=new URL(value);
 if(url.origin!=='https://checkout.stripe.com'||url.username||url.password||!url.pathname.startsWith('/c/pay/cs_test_'))throw Error('Unexpected test link');
 return url.href;
}
