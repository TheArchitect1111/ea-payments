import { NextRequest, NextResponse } from 'next/server';
import { guardAdminApi, adminApiUnauthorized } from '@/lib/api/admin-route';
import { validateQrDestination } from '@/lib/bricks/ea-branded-qr';
import { actorFromAdmin, listCampaigns, saveCampaign, qrFeatureEnabled, previewOrigin } from '@/src/bricks/ea-branded-qr/repository.mjs';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(req:NextRequest){
 if(!qrFeatureEnabled())return reply({error:'Not found'},404);
 const auth=await guardAdminApi(req);if(!auth.ok)return adminApiUnauthorized(auth);
 try{return reply({campaigns:await listCampaigns(actorFromAdmin(auth.user)),origin:previewOrigin()});}catch{return reply({error:'Preview campaign access unavailable'},403);}
}
export async function POST(req:NextRequest){
 if(!qrFeatureEnabled())return reply({error:'Not found'},404);
 const auth=await guardAdminApi(req);if(!auth.ok)return adminApiUnauthorized(auth);
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid origin'},403);
 let actor;try{actor=actorFromAdmin(auth.user)}catch{return reply({error:'Admin scope denied'},403);}
 try{
  const raw=await req.text();if(raw.length>105000)return reply({error:'Request too large'},413);
  const b=JSON.parse(raw);
  if(!b||typeof b.clientName!=='string'||typeof b.label!=='string'||typeof b.destination!=='string'||typeof b.active!=='boolean'||typeof b.logo!=='string')throw Error('Invalid campaign');
  const clientName=b.clientName.trim(),label=b.label.trim();
  if(!clientName||clientName.length>80||!label||label.length>80||b.logo.length>100000||(b.logo&&!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(b.logo)))throw Error('Invalid fields');
  if(b.logo&&!Buffer.from(b.logo.split(',')[1],'base64').subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Invalid PNG');
  const destination=validateQrDestination(b.destination);
  if(b.id!==undefined&&(typeof b.id!=='string'||!Number.isSafeInteger(b.revision)))throw Error('Invalid revision');
  return reply({campaign:await saveCampaign(actor,{id:b.id,revision:b.revision,clientName,label,destination,logo:b.logo,active:b.active}),origin:previewOrigin()});
 }catch{return reply({error:'Campaign could not be saved. Check fields, access and revision.'},400);}
}
