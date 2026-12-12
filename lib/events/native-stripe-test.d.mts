export function createTestStripeClient(Stripe:unknown,secretKey:string):unknown;
export function startTestCheckout(args:unknown):Promise<{sessionId:string;url:string}>;
export function handleTestEventWebhook(args:unknown):Promise<unknown>;
