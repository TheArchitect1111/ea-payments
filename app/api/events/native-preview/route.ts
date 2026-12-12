import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import {previewScope,previewStore,previewMailSender} from '@/lib/events/native-preview.mjs';
import {runnerAuthorized,previewAction} from '@/lib/events/native-runner.mjs';
import {createTestStripeClient} from '@/lib/events/native-stripe-test.mjs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function POST(req:NextRequest){
 if(process.env.VERCEL_ENV!=='preview'||process.env.EA_NATIVE_EVENTS_PREVIEW!=='1')return new Response(null,{status:404});
 try{
  if(!runnerAuthorized(req.headers.get('authorization')))return new Response(null,{status:401});
  const scope=previewScope();if(!scope)return new Response(null,{status:404});
  const raw=await req.text();if(raw.length>4096)return new Response(null,{status:413});
  const input=JSON.parse(raw);
  const stripe=input?.action==='checkout'?createTestStripeClient(Stripe,process.env.EA_NATIVE_EVENTS_STRIPE_TEST_KEY||''):undefined;
  const send=input?.action==='tick'?previewMailSender():undefined;
  const result=await previewAction({scope,store:previewStore(scope),stripe,send,clock:Date.now,origin:process.env.EA_NATIVE_EVENTS_PREVIEW_ORIGIN||'',input});
  return NextResponse.json({ok:true,result},{headers:{'Cache-Control':'no-store'}});
 }catch{return NextResponse.json({ok:false,error:'Preview operation rejected or unavailable'},{status:503});}
}
