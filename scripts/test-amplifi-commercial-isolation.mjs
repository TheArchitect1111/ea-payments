import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Stripe from 'stripe';

const branch='ea/amplifi-certification-20261208';
const base='appS4r4NJnH5rntzg';
const secret='whsec_fixture_not_a_real_secret';
const sdk=new Stripe('sk_test_fixture');
Object.assign(process.env,{VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:branch,AIRTABLE_PAYMENTS_BASE_ID:base,AIRTABLE_PLATFORM_BASE_ID:base,AIRTABLE_API_KEY:'fixture',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_SECRET_KEY:'sk_live_fixture_not_real',AMPLIFI_TEST_STRIPE_WEBHOOK_SECRET:secret});
let f;
const plan={id:'amplifi_social',kind:'subscription',name:'Social',displayName:'Amplifi Social',description:'Fixture',interval:'month',priceCents:2900,airtablePackageName:'Amplifi',stripePriceEnvKey:'STRIPE_PRICE_AMPLIFI_SOCIAL',allowInlineStripePrice:true,moduleIds:['amplifi'],portalConfig:{platform:'efficiency-architects',loginPath:'/portal/login'}};
const forbidden=()=>{throw new Error('Live or unrelated side effect attempted');};
const mocks={
 'next/server':{NextResponse:{json:(body,init)=>Response.json(body,init)}},
 'stripe':{default:class { constructor(key){assert.equal(key,'sk_test_fixture');return {balance:{retrieve:async()=>({livemode:false})},checkout:{sessions:{create:async p=>{f.checkout=p;return {url:'https://checkout.example.invalid/test'}},retrieve:async()=>f.session}},subscriptions:{retrieve:async()=>f.subscription},webhooks:sdk.webhooks}}}},
 '@/lib/stripe':{getStripe:forbidden},
 '@/lib/subscription-catalog':{getPurchasableSubscriptionPlans:()=>[plan],getSubscriptionPlan:id=>id===plan.id?plan:undefined},
 '@/lib/platform/payments-bridge':{resolveCheckoutOffer:id=>id===plan.id?plan:null,isCheckoutOfferPurchasable:()=>true,buildCommerceCheckoutMetadata:(o,extra)=>({commerceOfferId:o.id,planId:o.id,...extra})},
 '@/lib/airtable':{createOrUpdateClientRecord:async x=>{f.writes++;f.client={...x,portalSlug:'cert-fixture',portalAccessStatus:'Active'};return {ok:true,recordId:'recClient'}},getClientByRecordId:async()=>f.client,getProposalByRecordId:forbidden,updateProposal:forbidden},
 '@/lib/portal-universal/bricks/amanda/stripe':{fulfillPortableAmandaSession:forbidden},
 '@/lib/catalog':{getCatalogItem:forbidden},
 '@/lib/package-fulfillment':{buildPackageFulfillmentPlan:forbidden},
 '@/lib/email':{sendWelcomeEmail:forbidden,sendAdminNotification:forbidden,sendPaymentConfirmationEmail:forbidden},
 '@/lib/partner-network':{createOpportunityRecord:forbidden},
 '@/lib/make-webhooks':{fireOnboardingWebhook:forbidden},
 '@/lib/pulse-bus':{emitPulseEvent:forbidden},
 '@/lib/launch-verification':{isLaunchVerificationSession:forbidden},
 '@/lib/launch-verification-flow':{handleLaunchVerificationPayment:forbidden},
 '@/lib/client-lifecycle':{lifecycleForPaidClient:()=>({})},
 '@/lib/subscription-sync':{persistSubscriptionBilling:async(id,x)=>{f.org={id,portalSlug:'cert-fixture',stripeSubscriptionId:x.stripeSubscriptionId,stripeCustomerId:x.stripeCustomerId,subscriptionPlanId:x.planId,subscriptionStatus:x.status}},applySubscriptionEntitlements:async(id,p,status)=>{f.entitlements=[{moduleId:'amplifi',status:status==='active'?'active':status==='trialing'?'trial':'suspended'}]},handleInvoicePaid:forbidden,handleSubscriptionLifecycle:forbidden,resolveOrganizationIdForSubscription:forbidden},
 '@/lib/fulfill-paid-client':{DEFAULT_PORTAL_CONFIG:{},fulfillPaidClient:forbidden},
 '@/lib/portal-access':{createPortalAccess:async()=>({ok:true,slug:'cert-fixture',username:'fixture',tempPassword:'fixture'})},
 '@/lib/organizations':{ensureOrganizationForPortal:async()=>({orgId:'recOrg'}),getOrganizationById:async()=>f.org,findOrganizationByStripeCustomerId:async()=>f.org,findOrganizationByPortalSlug:async()=>f.org},
 '@/lib/memberships':{ensureOwnerMembership:async()=>({role:'owner',membership:{id:'recMembership'}})},
 '@/lib/entitlements':{listEntitlementsForOrg:async()=>f.entitlements,syncPackageEntitlements:forbidden},
 '@/lib/platform-store':{platformQuery:async()=>f.prior||[],escapeAirtableString:s=>s.toLowerCase()},
 '@/lib/modules/portal-modules':{ensurePackageEntitlements:forbidden},
 '@/lib/connect-provision-hook':{provisionConnectAfterCheckout:forbidden},
 '@/lib/ctp-portal-host':{publicPortalLoginUrl:()=>'/portal/login',publicPortalUrl:()=>'/fixture'},
 '@/lib/platform-urls':{CANONICAL_CTP_INTAKE_URL:'/fixture'},
 '@/lib/amanda-catherine/payment-fulfillment':{fulfillAmandaCheckout:forbidden,isAmandaCheckoutSession:forbidden},
 '@/lib/amanda-catherine/practitioner-kit-orders':{isAmandaKitSession:forbidden,recordAmandaKitOrder:forbidden},
 '@/lib/amanda-catherine/owner-payment-notification':{notifyAmandaOwnerOfEnrollment:forbidden},
};
globalThis.__amplifiCommerceMocks=mocks;
globalThis.fetch=async url=>{if(String(url)==='https://api.airtable.com/v0/meta/bases')return Response.json(f.inventory??{bases:[{id:base}]},{status:f.inventoryStatus||200});assert.ok(String(url).startsWith('https://api.airtable.com/v0/'+base+'/'));return new Response('{}',{status:f.storageStatus||200});};
async function load(entry){
  const b=await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'mock-boundaries',setup(b){
    b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'fixture'}:undefined);
    b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:Object.keys(mocks[a.path]).map(k=>k==='default'?'export default globalThis.__amplifiCommerceMocks['+JSON.stringify(a.path)+'].default;':'export const '+k+'=globalThis.__amplifiCommerceMocks['+JSON.stringify(a.path)+']['+JSON.stringify(k)+'];').join('\n'),loader:'js'}));
  }}]});
  return import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
}
const checkout=await load('app/api/checkout/subscription/route.ts');
const webhook=await load('app/api/webhooks/stripe/route.ts');
const guard=await load('lib/amplifi-plan-guard.ts');
const reset=()=>{f={writes:0,entitlements:[],session:{id:'cs_test_fixture',livemode:false,status:'complete',payment_status:'paid',mode:'subscription',customer:'cus_fixture',subscription:'sub_fixture',amount_total:2900,metadata:{eaCertification:'amplifi-20261208',planId:plan.id,clientEmail:'ea-amplifi-cert-fixture@example.com',clientName:'Fixture'}},subscription:{id:'sub_fixture',livemode:false,status:'active',customer:'cus_fixture',metadata:{eaCertification:'amplifi-20261208',planId:plan.id}}};return f;};
const request=(email='ea-amplifi-cert-fixture@example.com')=>new Request('https://example.invalid',{method:'POST',body:JSON.stringify({name:'Fixture',organization:'Fixture',email,planId:plan.id})});
reset();delete process.env.AMPLIFI_TEST_STRIPE_WEBHOOK_SECRET;assert.equal((await checkout.POST(request())).status,503);assert.equal(f.checkout,undefined);process.env.AMPLIFI_TEST_STRIPE_WEBHOOK_SECRET=secret;
console.log('MISSING TEST WEBHOOK DENIED: PASS');
reset();process.env.AIRTABLE_PAYMENTS_BASE_ID='wrong';assert.equal((await checkout.POST(request())).status,503);assert.equal(f.checkout,undefined);process.env.AIRTABLE_PAYMENTS_BASE_ID=base;
console.log('SHARED STORAGE DENIED: PASS');
reset();f.storageStatus=403;assert.equal((await checkout.POST(request())).status,503);assert.equal(f.checkout,undefined);
console.log('STORAGE ACCESS DENIED: PASS');
reset();assert.equal((await checkout.POST(request('real@example.com'))).status,503);assert.equal(f.checkout,undefined);
console.log('REAL CUSTOMER IDENTITY DENIED: PASS');
reset();assert.equal((await checkout.POST(request())).status,200);assert.equal(f.checkout.metadata.eaCertification,'amplifi-20261208');assert.equal(f.checkout.line_items[0].price_data.unit_amount,2900);assert.ok(f.checkout.success_url.includes('vercel.app'));
console.log('TEST CHECKOUT CONTRACT: PASS');
function event(type='checkout.session.completed',live=false,valid=true){const body=JSON.stringify({id:'evt_fixture',object:'event',type,livemode:live,data:{object:{id:type==='checkout.session.completed'?'cs_test_fixture':'sub_fixture'}}});return new Request('https://example.invalid',{method:'POST',body,headers:{'stripe-signature':valid?sdk.webhooks.generateTestHeaderString({payload:body,secret}):'invalid'}});}
reset();assert.equal((await webhook.POST(event('checkout.session.completed',false,false))).status,400);assert.equal(f.writes,0);
console.log('INVALID SIGNATURE DENIED: PASS');
reset();assert.equal((await webhook.POST(event('checkout.session.completed',true))).status,403);assert.equal(f.writes,0);
console.log('LIVE EVENT DENIED: PASS');
reset();f.session.payment_status='unpaid';assert.equal((await webhook.POST(event())).status,409);assert.equal(f.writes,0);
console.log('UNPAID CHECKOUT DENIED: PASS');
reset();assert.equal((await webhook.POST(event())).status,200);assert.equal(f.writes,1);assert.equal(f.org.subscriptionStatus,'active');assert.equal(f.client.commerceOfferId,plan.id);
console.log('SIGNED TEST FULFILLMENT CONTRACT: PASS');
let session={slug:'cert-fixture',orgId:'recOrg'};
assert.equal((await guard.guardAmplifiCapability(session,'publishing')).allowed,true);
assert.equal((await guard.guardAmplifiCapability({...session,slug:'other'},'publishing')).allowed,false);
f.subscription.status='canceled';assert.equal((await webhook.POST(event('customer.subscription.deleted'))).status,200);assert.equal(f.org.subscriptionStatus,'canceled');assert.equal((await guard.guardAmplifiCapability(session,'publishing')).allowed,false);
console.log('TENANT AND CANCELLED SUBSCRIPTION DENIAL: PASS');
reset(); process.env.VERCEL_GIT_COMMIT_REF='ea/bricks-launch-run1-20261208';
const probe=()=>checkout.GET({nextUrl:new URL('https://example.invalid/api/checkout/subscription?diagnostic=stripe-test')});
let diagnostics=await (await probe()).json();
assert.equal(diagnostics.isolatedStore,true);
assert.equal(diagnostics.storeAccess,true);
assert.equal(diagnostics.certificationCheckoutScope,false);
process.env.AIRTABLE_PLATFORM_BASE_ID='wrong';
diagnostics=await (await probe()).json();
assert.equal(diagnostics.storeAccess,false);
assert.equal(diagnostics.isolatedStore,false);
process.env.AIRTABLE_PLATFORM_BASE_ID=base;
assert.equal((await checkout.POST(request())).status,503);
assert.equal((await webhook.POST(event())).status,503);
assert.equal(f.writes,0); assert.equal(f.checkout,undefined);
// The already-protected workload branch must retain the same payment write denial.
reset(); process.env.VERCEL_GIT_COMMIT_REF='ea/final-release-preview-20261205';
diagnostics=await (await probe()).json();
assert.equal(diagnostics.isolatedStore,true);
assert.equal(diagnostics.storeAccess,true);
assert.equal(diagnostics.storage.credentialScopeVerified,true);
assert.equal(diagnostics.certificationCheckoutScope,false);
for(const inventory of [{bases:[]},{bases:[{id:'wrong'}]},{bases:[{id:base},{id:'other'}]},{bases:[{id:base}],offset:'next'}]){
 f.inventory=inventory;diagnostics=await (await probe()).json();assert.equal(diagnostics.storeAccess,false);assert.equal(diagnostics.storage.credentialScopeVerified,false);
}
delete f.inventory; f.inventoryStatus=403;assert.equal((await (await probe()).json()).storeAccess,false);delete f.inventoryStatus;
assert.equal((await checkout.POST(request())).status,503);
assert.equal((await webhook.POST(event())).status,503);
assert.equal((await webhook.POST(event('customer.subscription.deleted'))).status,503);
assert.equal(f.writes,0); assert.equal(f.checkout,undefined);
process.env.VERCEL_GIT_COMMIT_REF='unrelated-preview';assert.equal((await probe()).status,404);
process.env.VERCEL_GIT_COMMIT_REF=branch;
console.log('PROTECTED BRANCH EFFECTIVE SANDBOX CREDENTIAL SCOPE: PASS');
console.log('CONSOLIDATED AND PROTECTED WORKLOAD PREVIEW PAYMENT DENIAL: PASS');
console.log('ISOLATED COMMERCE CONTRACT: PASS');
