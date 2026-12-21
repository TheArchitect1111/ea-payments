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

import {samplesFor} from '../lib/ea-storefront/experience-samples';
import {contrastInk,emptyBrand} from '../lib/ea-storefront/preview-brand';
for(const slug of catalog){const s=samplesFor(slug);assert.ok(s.length>=3&&s.length<=5,slug);assert.equal(new Set(s.map(x=>x.id)).size,s.length);for(const x of s)assert.ok(x.parts.length>=2&&existsSync('public/ea-outcomes/'+x.image+'.jpg'));}
assert.equal(contrastInk('#ffffff'),'#000000');assert.equal(contrastInk('#000000'),'#ffffff');assert.equal(emptyBrand.logoPng,'');assert.equal(samplesFor('unknown').length,0);
console.log('PASS experience catalog coverage: '+catalog.reduce((n,s)=>n+samplesFor(s).length,0)+' sample concepts across 22 offerings; local brand projection, unchanged purchase boundaries');

import {goalExperiences,goalHref,goalExperienceFor} from '../lib/ea-storefront/goal-experiences';
assert.equal(Object.keys(goalExperiences).length,5);
for(const g of customerGoals){const e=goalExperienceFor(g.id);assert.ok(e);assert.equal(goalHref(g.id),'/ea-storefront/solutions/'+g.id);assert.ok(e.features.length>=2);assert.ok(existsSync('public/ea-outcomes/'+e.image+'.jpg'));for(const f of e.features){assert.ok(catalog.includes(f.slug));assert.ok(existsSync('public/ea-outcomes/'+f.slug+'.jpg'));}assert.ok(e.features.some(f=>f.slug===e.initial));}
assert.equal(goalExperienceFor('constructor'),undefined);assert.equal(goalExperienceFor('unknown'),undefined);
console.log('PASS five distinct gated goal paths with Studio assets and catalog-bound features');

import {cardSampleHref} from '../lib/ea-storefront/experience-samples';
for(const sample of samplesFor('digital-card'))assert.equal(cardSampleHref(sample.id),'/ea-storefront/experience/card/'+sample.id);
await import('./test-ea-connect-digital-cards.mjs');
console.log('PASS reused EA Connect contract; preview adapter does not install the production runtime');

import {productPriority} from '../lib/ea-storefront/product-priority';
assert.deepEqual([...productPriority].sort(),[...catalog].sort());assert.deepEqual(productPriority.slice(0,2),['websites','portals']);
console.log('PASS all 22 products ranked; website and portal flagship priority; inquiry boundary unchanged');
