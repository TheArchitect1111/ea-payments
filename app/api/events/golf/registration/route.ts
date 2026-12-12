import {NextRequest,NextResponse} from 'next/server';
import Stripe from 'stripe';
import {approvedGolfRelease,scopedGolfStore,publicGolfAction,golfStripe,golfCheckout} from '@/lib/events/golf-public-runtime.mjs';
export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
 try{
  const c=approvedGolfRelease();if(!c)return new Response(null,{status:404});
  if(req.headers.get('origin')!==c.origin)return new Response(null,{status:403});
  const raw=await req.text();if(raw.length>8192)return new Response(null,{status:413});
  const input=JSON.parse(raw),store=scopedGolfStore(c),secret=process.env.EA_NATIVE_GOLF_PUBLIC_SIGNING_SECRET!;
  const checkout=input?.action==='checkout'?golfCheckout(c,store,golfStripe(c,Stripe),Date.now,secret):undefined;
  const result=await publicGolfAction({c,store,secret,clock:Date.now,input,ip:req.headers.get('x-vercel-forwarded-for')||'',checkout});
  return NextResponse.json({ok:true,result},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({ok:false,error:'Registration request could not be completed. Please check the details and try again.'},{status:400,headers:{'Cache-Control':'private, no-store'}});}
}
