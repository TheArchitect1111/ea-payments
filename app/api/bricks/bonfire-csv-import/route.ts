/**
 * TB3 provider policy: Printful is the exclusive merchandise fulfillment provider.
 * The retired TB3 Bonfire seller import is intentionally fail-closed.
 * Other tenants' independent Bonfire integrations are not changed here.
 */
export const runtime = 'nodejs';
export function GET() { return Response.json({error:'Not found'},{status:404}); }
export function POST() {
  return Response.json({error:'TB3 Bonfire order imports are retired. No orders were imported.'},{status:410});
}
