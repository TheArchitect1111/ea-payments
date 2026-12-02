import { TB3_ORGANIZATION_ID } from './contracts';
import { PrintfulError } from './printful-transport';

export type FulfillmentProvider = 'printful' | 'bonfire';
export const TB3_PRINTFUL_STORE_ID = 18945233;

export function fulfillmentProviderForTenant(organizationId: string): FulfillmentProvider {
  return organizationId === TB3_ORGANIZATION_ID ? 'printful' : 'bonfire';
}

export function requireFulfillmentProvider(
  organizationId: string,
  provider: string,
): FulfillmentProvider {
  const expected = fulfillmentProviderForTenant(organizationId);
  if (provider !== expected) {
    throw new PrintfulError(
      403,
      `Fulfillment provider ${provider} is not allowed for this tenant; expected ${expected}.`,
    );
  }
  return expected;
}

export function resolveTenantFulfillment(
  organizationId: string,
  environment: Record<string, string | undefined> = process.env,
): { provider: FulfillmentProvider; storeId?: number } {
  const provider = fulfillmentProviderForTenant(organizationId);
  if (provider === 'printful') {
    if (!environment.PRINTFUL_API_KEY?.trim()) {
      throw new PrintfulError(503, 'Merchandise connection unavailable.');
    }
    return { provider, storeId: TB3_PRINTFUL_STORE_ID };
  }
  return { provider };
}
