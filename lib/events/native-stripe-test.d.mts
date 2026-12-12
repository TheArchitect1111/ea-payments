export function createTestStripeClient(Stripe:unknown,secretKey:string):unknown;
export function startTestCheckout(args:unknown):Promise<{sessionId:string;url:string}>;
export function handleTestEventWebhook(args:unknown):Promise<unknown>;

export function createLiveEventStripeClient(Stripe:unknown,secretKey:string,approval:string):unknown;
export function startEventCheckout(args:unknown):Promise<{sessionId:string;url:string}>;
export function handleEventWebhook(args:unknown):Promise<unknown>;
export function eventStripeMode(stripe:unknown):'test'|'live';
