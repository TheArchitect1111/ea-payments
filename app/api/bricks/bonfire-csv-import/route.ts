
export const runtime = 'nodejs';
export async function GET(){
 return Response.json({error:'Not found'},{status:404});
}
export async function POST(){
 return Response.json({error:'TB3 requires Printful; Bonfire import disabled'},{status:410});
}
