import {NextRequest,NextResponse} from 'next/server';
import Stripe from 'stripe';
import {approvedGolfRelease,scopedGolfStore,verifiedGolfState,golfStripe,publicGolfMail,golfPublicLink} from '@/lib/events/golf-public-runtime.mjs';
import {cronAuthorized,runGolfAutomation} from '@/lib/events/golf-automation.mjs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(req:NextRequest){
 try{
  const c=approvedGolfRelease();if(!c)return new Response(null,{status:404});
  if(!cronAuthorized(req.headers.get('authorization'),process.env.CRON_SECRET))return new Response(null,{status:401});
  const store=scopedGolfStore(c);await verifiedGolfState(store,c);
  const result=await runGolfAutomation({c,store,stripe:golfStripe(c,Stripe),send:publicGolfMail(c),clock:Date.now,resolveLink:async(_scope:unknown,orderId:string)=>golfPublicLink(c,process.env.EA_NATIVE_GOLF_PUBLIC_SIGNING_SECRET!,orderId)});
  return NextResponse.json({ok:true,result},{headers:{'Cache-Control':'no-store'}});
 }catch{return NextResponse.json({ok:false,error:'Golf automation unavailable'},{status:503});}
}
