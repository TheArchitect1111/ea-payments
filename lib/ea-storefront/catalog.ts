import catalog from '@/config/ea-storefront-catalog.json';
import fulfillment from '@/config/ea-storefront-fulfillment.json';
import pricing from '@/config/ea-storefront-approved-pricing.json';

export function getStorefrontProducts() {
  return catalog.products.map(product => {
    const contract = fulfillment.offerings.find(
      item => item.slug === product.slug
    );

    const approved = pricing.offerings[product.slug as keyof typeof pricing.offerings];
    const price = approved?.mode === 'quote' ? 'Quote after scope review'
      : approved?.mode === 'free' ? 'Free'
      : typeof approved?.amountCents === 'number' ? `${(approved.amountCents / 100).toFixed(0)}`
      : 'Price pending';
    return {
      ...product,
      price,
      approvedPrice: approved ?? null,
      capabilities: contract?.proposedCapabilities ?? [],
      commercialStatus: 'DISABLED' as const,
      purchasable: false,
      fulfillmentVerified: false
    };
  });
}

export function getStorefrontProduct(slug: string) {
  return getStorefrontProducts().find(
    product => product.slug === slug
  ) ?? null;
}

export function getStorefrontFamilies() {
  const products = getStorefrontProducts();

  return Object.entries(catalog.families).map(([id, family]) => ({
    id,
    ...family,
    products: products.filter(product => product.cats.includes(id))
  }));
}

export function getStorefrontLaunchStatus() {
  return {
    families: getStorefrontFamilies().length,
    products: getStorefrontProducts().length,
    checkoutEnabled: false,
    productionEligible: false,
    status: 'PENDING_OPERATIONAL_CERTIFICATION'
  };
}
