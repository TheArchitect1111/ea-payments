import assert from 'node:assert/strict';
import {
  getStorefrontProducts,
  getStorefrontProduct,
  getStorefrontFamilies,
  getStorefrontLaunchStatus
} from '../lib/ea-storefront/catalog';

const products = getStorefrontProducts();
const families = getStorefrontFamilies();
const expectedPrices: Record<string, number | null> = {"business-launch-kit":4900,"brand-identity":3900,"marketing-design":2900,"presentations":2900,"career-kit":4900,"headshots":3900,"portfolio":4900,"media-kit":4900,"websites":null,"automation":null,"portals":null,"customer-acquisition":null,"qr":0,"digital-card":0,"invitations":1900,"celebration-kit":2900,"memory-book":3900,"vision-board":1900,"greeting-cards":900,"digital-art":1900,"planners":1400,"resources":900};
assert.equal(Object.keys(expectedPrices).length, products.length);

assert.equal(products.length, 22);
assert.equal(families.length, 5);
assert.equal(new Set(products.map(p => p.slug)).size, 22);

for (const product of products) {
  assert.ok(Object.hasOwn(expectedPrices, product.slug));
  const cents = expectedPrices[product.slug];
  assert.equal(product.approvedPrice?.amountCents, cents);
  assert.equal(product.approvedPrice?.mode, cents === null ? 'quote' : cents === 0 ? 'free' : 'fixed');
  assert.equal(product.price, cents === null ? 'Quote after scope review' : cents === 0 ? 'Free' : `${cents / 100}`);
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
