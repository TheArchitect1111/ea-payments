import assert from 'node:assert/strict';
import {getStorefrontProducts} from '../lib/ea-storefront/catalog';
import {resolveOfferingWorkflow} from '../lib/ea-storefront/workflow';

const products = getStorefrontProducts();
assert.equal(products.length,22);

for (const product of products) {
  const workflow = resolveOfferingWorkflow(product.slug);
  assert.ok(workflow,product.slug);
  assert.ok(workflow.requiredInputs.length,product.slug);
  assert.ok(workflow.engine,product.slug);
  assert.equal(workflow.checkoutEnabled,false);
  console.log('PASS: Intake workflow '+product.slug+' -> '+workflow.engine);
}

assert.equal(resolveOfferingWorkflow('qr')?.mode,'instant');
assert.equal(resolveOfferingWorkflow('digital-card')?.mode,'portal');
assert.equal(resolveOfferingWorkflow('unknown'),null);

console.log('PASS: 22 shared offering intake workflows');
