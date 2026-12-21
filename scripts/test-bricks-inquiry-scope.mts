import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BRICKS_INQUIRY_BRANCH, bricksInquiryPreview, inquiryOfferingAllowed, inquiryCopy, resolveInquiryOffering} from '../lib/ea-storefront/inquiry-scope.ts';
const catalog=JSON.parse(readFileSync('config/ea-storefront-catalog.json','utf8')) as {products:{slug:string}[]};
assert.deepEqual(catalog.products.map(p=>p.slug).filter(inquiryOfferingAllowed).sort(),['qr','websites']);
for(const slug of [undefined,null,'','QR','digital-card','__proto__','constructor',['qr']]) assert.equal(inquiryOfferingAllowed(slug),false);
assert.equal(bricksInquiryPreview({VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:BRICKS_INQUIRY_BRANCH}),true);
assert.equal(bricksInquiryPreview({VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'production',VERCEL_GIT_COMMIT_REF:BRICKS_INQUIRY_BRANCH}),false);
assert.equal(bricksInquiryPreview({VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:BRICKS_INQUIRY_BRANCH}),false);
assert.equal(bricksInquiryPreview({VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'main'}),false);
assert.match(inquiryCopy('qr').delivery,/confirmed before any order/);
assert.match(inquiryCopy('websites').delivery,/confirmed before any order/);
console.log('PASS Bricks inquiry policy: exact two offerings, malformed/other slugs denied, Preview branch isolation and non-promissory delivery copy');

assert.deepEqual(resolveInquiryOffering(undefined,false),{ok:true});
assert.deepEqual(resolveInquiryOffering(undefined,true),{ok:true});
for (const slug of ['qr','websites'] as const) {
  assert.deepEqual(resolveInquiryOffering(slug,true),{ok:true,offering:slug});
  assert.deepEqual(resolveInquiryOffering(slug,false),{ok:false});
}
for(const {slug} of catalog.products.filter(p=>!inquiryOfferingAllowed(p.slug))) assert.deepEqual(resolveInquiryOffering(slug,true),{ok:false});
for(const bad of [null,'','QR',' qr','qr ','digital-card','__proto__','constructor',['qr'],{slug:'qr'},false,0]) assert.deepEqual(resolveInquiryOffering(bad,true),{ok:false});
const api=readFileSync('app/api/contact/route.ts','utf8');
assert.ok(api.indexOf('if (!attribution.ok)')>0 && api.indexOf('if (!attribution.ok)')<api.indexOf('await sendInternalNotification('));
assert.match(readFileSync('app/contact/ContactForm.tsx','utf8'),/\{ offering \}/);
console.log('PASS Bricks structured inquiry attribution: allowed offerings only, absent generic attribution remains valid, validation precedes notification.');
