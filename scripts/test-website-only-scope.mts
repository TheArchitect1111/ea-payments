import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {marketingScope} from '../lib/ea-storefront/marketing';
import {BRICKS_INQUIRY_BRANCH,inquiryOfferingAllowed,resolveInquiryOffering} from '../lib/ea-storefront/inquiry-scope';
import {customerGoals,recommendSituation,inquiryContext} from '../lib/ea-storefront/customer-journey';
const preview={VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_GIT_COMMIT_REF:BRICKS_INQUIRY_BRANCH};
const live={VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',EA_PUBLIC_STOREFRONT_ENABLED:'true',EA_PUBLIC_BRICKS_INQUIRY_ENABLED:'true'};
assert.equal(marketingScope(preview,'localhost'),true);
assert.equal(marketingScope({...preview,VERCEL_GIT_COMMIT_REF:'master'},'localhost'),false);
assert.equal(marketingScope({...preview,VERCEL_TARGET_ENV:'production'},'localhost'),false);
assert.equal(marketingScope({},'efficiencyarchitects.online'),false);
assert.equal(marketingScope(live,'efficiencyarchitects.online'),true);
for(const host of ['portal.efficiencyarchitects.online','app.efficiencyarchitects.online','amandacatherine.ca','tb3.online','ea-payments.vercel.app','efficiencyarchitects.online.evil.invalid',null])assert.equal(marketingScope(live,host),false);
for(const key of ['EA_PUBLIC_STOREFRONT_ENABLED','EA_PUBLIC_BRICKS_INQUIRY_ENABLED'])assert.equal(marketingScope({...live,[key]:''},'efficiencyarchitects.online'),false);
const catalog=JSON.parse(readFileSync('config/ea-storefront-catalog.json','utf8')).products.map((p:{slug:string})=>p.slug);
assert.deepEqual(customerGoals.flatMap(g=>[...g.offerings]).sort(),catalog.sort());
for(const p of catalog){assert.equal(inquiryOfferingAllowed(p),p==='qr'||p==='websites');assert.equal(resolveInquiryOffering(p,false).ok,false);}
assert.deepEqual(recommendSituation('I need a QR code'),{goal:'attract',offering:'qr'});
assert.deepEqual(recommendSituation('I need a website'),{goal:'attract',offering:'websites'});
assert.deepEqual(recommendSituation('I want a digital business card'),{goal:'attract',offering:null});
assert.match(inquiryContext('attract','qr').message,/Attract more customers/);
for(const path of ['app/ea-storefront/product/[slug]/sandbox/page.tsx','app/api/ea-storefront/qr/route.ts','app/api/ea-storefront/orders/route.ts','app/api/ea-storefront/design/route.ts'])assert.equal(existsSync(path),false,path);
console.log('PASS website-only isolation: 22 catalog mappings, two inquiry offerings, exact branch and host/flag boundaries, no commerce or generation routes');

for(const slug of catalog)assert.ok(existsSync('public/ea-outcomes/'+slug+'.jpg'),slug);
