import { getStorefrontProduct } from './catalog';

export function resolveOfferingWorkflow(slug: string) {
  const product = getStorefrontProduct(slug);
  if (!product) return null;

  const capabilities = product.capabilities;

  const engine =
    capabilities.includes('connect') ? 'connect' :
    capabilities.includes('factory') ? 'factory' :
    capabilities.includes('design-studio') ? 'design-studio' :
    capabilities.includes('amplifi') ? 'amplifi' :
    capabilities.includes('resources') ? 'resources' : null;

  if (!engine) return null;

  return {
    slug,
    title: product.title,
    engine,
    capabilities,
    requiredInputs: product.inputs,
    delivery: product.delivery,
    mode: slug === 'qr' ? 'instant' :
      slug === 'digital-card' ? 'portal' :
      'guided-intake',
    checkoutEnabled: false
  };
}
