import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import {previewScope,previewStore} from '@/lib/events/native-preview.mjs';
import {previewWebhook} from '@/lib/events/native-runner.mjs';
import {createTestStripeClient} from '@/lib/events/native-stripe-test.mjs';
export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
 if(process.env.VERCEL_ENV!=='preview'||process.env.EA_NATIVE_EVENTS_PREVIEW!=='1')return new Response(null,{status:404});
 try{
  const scope=previewScope();if(!scope)return new Response(null,{status:404});
  const rawBody=await req.text();if(rawBody.length>262144)return new Response(null,{status:413});
  const result=await previewWebhook({stripe:createTestStripeClient(Stripe,process.env.EA_NATIVE_EVENTS_STRIPE_TEST_KEY||''),store:previewStore(scope),scope,rawBody,signature:req.headers.get('stripe-signature')||'',signingSecret:process.env.EA_NATIVE_EVENTS_STRIPE_WEBHOOK_SECRET||'',clock:Date.now});
  return NextResponse.json({ok:true,result});
 }catch{return NextResponse.json({ok:false,error:'Webhook not accepted'},{status:400});}
}
