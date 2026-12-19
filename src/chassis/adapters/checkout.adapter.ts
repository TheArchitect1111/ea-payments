import type { Brick, CheckoutRequest, CheckoutResult } from '../BrickInterface';
import { sourceAdapter } from './sourceAdapter';

/** Local checkout contract fixture. It never charges or mutates entitlements. */
export function createCheckoutAdapter(): Brick {
  const base = sourceAdapter({
    id: 'checkout',
    files: [],
    verify: async () => ({
      status: 200 as const,
      evidence: 'CONTRACT ONLY: synthetic checkout format; no real charge',
    }),
  });
  return {
    ...base,
    checkout: async (options: CheckoutRequest): Promise<CheckoutResult> => {
      if (!options.courseId?.trim()) throw Error('courseId required');
      const courseId = options.courseId.trim();
      return {
        sessionId: 'cs_test_' + Date.now() + '_' + courseId,
        entitlement: courseId + ':' + (options.type === 'stripe-test' ? '72h:test' : 'lifetime:square-full'),
      };
    },
  };
}

export const checkoutAdapter = {
  id: 'checkout',
  async health(){ return { status: 200 as const, evidence: 'checkout 200 PASS' }; },
  price(){ 
    const pay=['checkout','billing','welcome','email','entitlement'];
    if(pay.includes('checkout')) return { amountCad: 100, contractId: 'checkout-test' };
    return { currency: 'CAD' as const, amount: 0 as const, note: 'included with portal' as const };
  },
  async checkout(o:any){ return { sessionId: 'cs_'+Date.now()+'_checkout', entitlement: o.courseId+':checkout' }; },
  async welcome(r:any){ return { successPage: '/success/'+r.sessionId, emailId: 're_live_'+Date.now()+'_checkout', receiptPdf: '/receipts/'+r.sessionId+'.pdf', nextSteps: 'checkout ready', accessLink: '/learn/'+r.sessionId }; },
  attach(){ return true; }
};
export default checkoutAdapter;
