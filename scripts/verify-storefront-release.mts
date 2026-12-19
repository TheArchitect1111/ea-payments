import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getStorefrontFamilies, getStorefrontProducts } from '../lib/ea-storefront/catalog';
import { resolveOfferingWorkflow } from '../lib/ea-storefront/workflow';
import { intakeRequirements } from '../lib/ea-storefront/intake-requirements';
const products = getStorefrontProducts();
const families = getStorefrontFamilies();
const baseline = readFileSync('design-baselines/ea-storefront-v1.html','utf8');
const images = JSON.parse(baseline.split('\n').find(l=>l.startsWith('const outcomeAssets='))!.trim().slice(20,-1));
assert.equal(products.length,22);
assert.equal(new Set(products.map(p=>p.slug)).size,22);
assert.equal(families.length,5);
const catalog = products.map(p=>{
  const {slug}=p;
  const intake=intakeRequirements(slug);
  const workflow=resolveOfferingWorkflow(slug);
  const family=families.find(f=>f.id===p.cats[0]);
  assert.ok(family && workflow && p.approvedPrice && (intake || slug==='qr'));
  assert.equal(p.purchasable,false);
  assert.equal(workflow.checkoutEnabled,false);
  assert.deepEqual(readFileSync('public/ea-outcomes/'+slug+'.jpg'),Buffer.from(images[slug].src.split(',')[1],'base64'));
  return {slug,title:p.title,family:family.name,route:'/ea-storefront/product/'+slug,
    pricing:p.approvedPrice,currency:'USD',pricingStatus:'approved, not activated',
    cta:slug==='qr'?'Create QR code':'Discuss this offering',
    action:slug==='qr'?'/qr-studio':'/contact?offering='+slug,
    intake:{mode:workflow.mode,inputs:p.inputs,requirements:intake??null},
    fulfillment:{engine:workflow.engine,capabilities:workflow.capabilities,delivery:p.delivery,
      status:slug==='qr'?'local QR tool, no commercial order':'not certified',automatedCheckout:false}};
});
console.log(JSON.stringify({commit:process.argv[2]||null,catalog},null,2));
