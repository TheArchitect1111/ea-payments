import {NextRequest,NextResponse} from 'next/server';
import Stripe from 'stripe';
import {requirePortalModule} from '@/lib/modules/portal-modules';
import {normalizeRole} from '@/lib/rbac';
import {staffPreviewScope,previewStore,previewMailSender} from '@/lib/events/native-preview.mjs';
import {previewAction} from '@/lib/events/native-runner.mjs';
import {createTestStripeClient} from '@/lib/events/native-stripe-test.mjs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function POST(req:NextRequest,{params}:{params:Promise<{slug:string}>}){
 if(process.env.VERCEL_ENV!=='preview'||process.env.EA_NATIVE_EVENTS_PREVIEW!=='1'||process.env.EA_NATIVE_EVENTS_GOLF_PREVIEW!=='1')return new Response(null,{status:404});
 const origin=process.env.EA_NATIVE_EVENTS_PREVIEW_ORIGIN||'';
 if(!origin||req.headers.get('origin')!==origin)return new Response(null,{status:403});
 const {slug}=await params;
 const {session}=await requirePortalModule(slug,'events');
 try{
  const scope=staffPreviewScope({organizationId:session.orgId,role:normalizeRole(session.role),admitted:true});if(!scope)return new Response(null,{status:403});
  const raw=await req.text();if(raw.length>4096)return new Response(null,{status:413});
  const input=JSON.parse(raw);
  if(!['register','checkout','tick'].includes(input?.action))return new Response(null,{status:400});
  const stripe=input.action==='checkout'?createTestStripeClient(Stripe,process.env.EA_NATIVE_EVENTS_STRIPE_TEST_KEY||''):undefined;
  const send=input.action==='tick'?previewMailSender():undefined;
  const result=await previewAction({scope,store:previewStore(scope),stripe,send,clock:Date.now,origin,input});
  return NextResponse.json({ok:true,result},{headers:{'Cache-Control':'no-store'}});
 }catch{return NextResponse.json({ok:false,error:'Synthetic operation unavailable'},{status:503});}
}
