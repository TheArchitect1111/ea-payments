import {createHmac,timingSafeEqual} from 'node:crypto';
import {applyEventCommand} from './native-lifecycle.mjs';
const hmac=(secret,value)=>createHmac('sha256',secret).update(value).digest('base64url');
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9-]{16,64}$/.test(v);
function requireSecret(secret){if(typeof secret!=='string'||secret.length<32)throw Error('registration signing secret required');}
export function makeToken(secret,scope,orderId,expiresAt){
 const payload=Buffer.from(JSON.stringify({scope,orderId,expiresAt})).toString('base64url');
 return payload+'.'+hmac(secret,payload);
}
function verifyToken(secret,scope,token,now){
 requireSecret(secret);if(typeof token!=='string'||token.length>2048)throw Error('invalid registration link');
 const [p,s,...rest]=token.split('.');if(!p||!s||rest.length)throw Error('invalid registration link');
 const a=Buffer.from(s),b=Buffer.from(hmac(secret,p));if(a.length!==b.length||!timingSafeEqual(a,b))throw Error('invalid registration link');
 let body;try{body=JSON.parse(Buffer.from(p,'base64url').toString('utf8'));}catch{throw Error('invalid registration link');}
 if(body.scope?.tenantId!==scope.tenantId||body.scope?.eventId!==scope.eventId||!Number.isSafeInteger(body.expiresAt)||now>=body.expiresAt||typeof body.orderId!=='string')throw Error('invalid registration link');
 return body.orderId;
}
const email=v=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const cleanName=v=>{if(typeof v!=='string'||!v.trim()||v.trim().length>100||/[\x00-\x1f]/.test(v))throw Error('invalid golfer name');return v.trim();};
const summary=o=>({orderId:o.id,status:o.status,participantCount:o.attendees.length,amount:o.amount,currency:o.currency,holdUntil:o.holdUntil});
/** Public registration business contract. Transport must supply a verified abuse/admission port;
 * no default bypass. Server determines price, event scope, refund policy and merchant.
 * Not wired to an enabled public endpoint pending live transport certification. */
export async function registerGolfOrder({store,scope,secret,clock,admit,input}){
 requireSecret(secret);
 if(!input||!validId(input.requestId)||!email(input.email)||!Array.isArray(input.names)||input.names.length<1||input.names.length>2||input.acceptTerms!==true||typeof admit!=='function')throw Error('invalid registration');
 const names=input.names.map(cleanName),buyerEmail=input.email.trim().toLowerCase();
 const admission=await admit({scope,buyerEmail,requestId:input.requestId});
 if(admission!==true&&(!admission||typeof admission.ipKey!=='string'||typeof admission.emailKey!=='string'))throw Error('registration admission denied');
 const current=await store.read(scope);
 if(current?.config?.tenantId!==scope.tenantId||current.config.eventId!==scope.eventId||current.config.unitAmount!==8500||current.config.currency!=='usd')throw Error('golf pricing configuration mismatch');
 const orderId='golf-'+hmac(secret,JSON.stringify([scope,input.requestId,buyerEmail])).slice(0,32);
 const next=await applyEventCommand(store,scope,{...scope,type:'register',commandId:'register-'+orderId,orderId,buyerEmail,attendees:names.map(name=>({name})),...(admission===true?{}:{admission}),...(input.termsRevision?{termsRevision:input.termsRevision}:{})},clock);
 const order=next.orders.find(o=>o.id===orderId);
 if(next.config.unitAmount!==8500||next.config.currency!=='usd')throw Error('golf pricing configuration mismatch');
 return {...summary(order),token:makeToken(secret,scope,orderId,next.config.startsAt+30*86400000)};
}
export async function golfOrderStatus({store,scope,secret,clock,token}){
 const orderId=verifyToken(secret,scope,token,clock()),s=await store.read(scope);
 if(s?.config?.tenantId!==scope.tenantId||s.config.eventId!==scope.eventId)throw Error('scope mismatch');
 const o=s.orders.find(o=>o.id===orderId);if(!o)throw Error('order not found');return summary(o);
}
export async function golfOrderCheckout({store,scope,secret,clock,token,checkout}){
 const order=await golfOrderStatus({store,scope,secret,clock,token});
 if(order.status!=='held'||order.holdUntil<=clock()||typeof checkout!=='function')throw Error('active reservation required');
 return checkout(order.orderId);
}

export async function cancelGolfOrder({store,scope,secret,clock,token,refundUntil}){
 const order=await golfOrderStatus({store,scope,secret,clock,token});
 if(['canceled','refund_required','refunded'].includes(order.status))return order;
 const now=clock();if(order.status==='paid'&&(!Number.isSafeInteger(refundUntil)||now>refundUntil))throw Error('refund policy cutoff passed');
 const state=await applyEventCommand(store,scope,{...scope,type:'cancel',commandId:'cancel-'+order.orderId,orderId:order.orderId,refundAuthorized:order.status==='paid'&&now<=refundUntil},()=>now);
 return summary(state.orders.find(o=>o.id===order.orderId));
}
