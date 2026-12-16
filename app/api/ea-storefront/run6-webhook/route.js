import {legalQuery} from '@/lib/trust-engine/native-agreement-store';
import {preview} from '@/lib/run6/scope.mjs';
import {sandbox,webhook} from '@/lib/run6/checkout.mjs';
export const runtime='nodejs';
export async function POST(req){
 if(process.env.VERCEL_ENV!=='preview')return new Response(null,{status:404});
 try{
  const release=preview();
  if(req.nextUrl.origin!==release.origin)return new Response(null,{status:403});
  return await webhook(legalQuery,sandbox(),release,await req.text(),req.headers.get('stripe-signature'));
 }catch{return new Response(null,{status:400})}
}
