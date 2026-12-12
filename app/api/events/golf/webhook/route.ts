import {NextRequest,NextResponse} from 'next/server';
import Stripe from 'stripe';
import {approvedGolfRelease,scopedGolfStore,verifiedGolfState,golfStripe} from '@/lib/events/golf-public-runtime.mjs';
import {handleEventWebhook} from '@/lib/events/native-stripe-test.mjs';
export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
 try{
  const c=approvedGolfRelease();if(!c)return new Response(null,{status:404});
  const rawBody=await req.text();if(rawBody.length>262144)return new Response(null,{status:413});
  const store=scopedGolfStore(c);await verifiedGolfState(store,c);
  await handleEventWebhook({stripe:golfStripe(c,Stripe),store,scope:c.scope,rawBody,signature:req.headers.get('stripe-signature')||'',signingSecret:process.env.EA_NATIVE_GOLF_STRIPE_WEBHOOK_SECRET!,clock:Date.now});
  return NextResponse.json({ok:true});
 }catch{return NextResponse.json({ok:false},{status:400})}
}
