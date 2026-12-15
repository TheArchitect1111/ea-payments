import assert from 'node:assert/strict';
import {
  getStorefrontProducts,
  getStorefrontProduct,
  getStorefrontFamilies,
  getStorefrontLaunchStatus
} from '../lib/ea-storefront/catalog';

const products = getStorefrontProducts();
const families = getStorefrontFamilies();

assert.equal(products.length, 22);
assert.equal(families.length, 5);
assert.equal(new Set(products.map(p => p.slug)).size, 22);

for (const product of products) {
  assert.ok(product.capabilities.length > 0);
  assert.ok(product.cats.length > 0);
  assert.ok(product.inputs.length > 0);
  assert.ok(product.includes.length > 0);
  assert.ok(product.delivery);
  assert.equal(product.purchasable, false);
  assert.equal(product.fulfillmentVerified, false);
  assert.equal(product.commercialStatus, 'DISABLED');
  assert.deepEqual(getStorefrontProduct(product.slug), product);
}

assert.equal(getStorefrontProduct('unknown-product'), null);
assert.equal(getStorefrontLaunchStatus().checkoutEnabled, false);
assert.equal(getStorefrontLaunchStatus().productionEligible, false);

for (const family of families) {
  assert.ok(family.products.length > 0);
}

console.log('PASS: 22 product contracts');
console.log('PASS: 5 product family endpoints');
console.log('PASS: Product lookup and capability mappings');
console.log('PASS: Customer inputs and delivery definitions');
console.log('PASS: Commercial operations fail closed');
