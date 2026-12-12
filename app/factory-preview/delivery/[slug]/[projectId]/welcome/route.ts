import {NextRequest,NextResponse} from 'next/server';
import {previewWelcome} from '@/lib/client-delivery/preview-welcome';
import {resolveFactoryPreviewPrincipal} from '@/lib/factory-preview-identity';
import {isFactorySyntheticSameOrigin} from '@/lib/factory-synthetic-project-access.mjs';
export const dynamic='force-dynamic';
type Context={params:Promise<{slug:string;projectId:string}>};
const headers={'Cache-Control':'private, no-store'};
const deny=()=>new Response('Unavailable',{status:404,headers});
async function handle(req:NextRequest,ctx:Context,submit:boolean){
 const {slug,projectId}=await ctx.params;
 const principal=resolveFactoryPreviewPrincipal(req,slug,'client');
 if(!principal)return deny();
 let version:string|undefined;
 if(submit){
   const length=Number(req.headers.get('content-length'));
   if(!isFactorySyntheticSameOrigin(req)||!Number.isInteger(length)||length<1||length>2048)return deny();
   const data=await req.json().catch(()=>null);
   if(typeof data?.version!=='string'||!(/^[a-f0-9]{64}$/).test(data.version))return deny();
   version=data.version;
 }
 const kit=await previewWelcome(principal,projectId,version).catch(()=>null);
 if(!kit)return deny();
 return submit?NextResponse.json({acknowledged:kit.receipt.acknowledged},{headers}):
   new Response(kit.body,{headers:{...headers,'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="welcome-kit.txt"','X-Content-Type-Options':'nosniff','Content-Security-Policy':'sandbox'}});
}
export function GET(req:NextRequest,ctx:Context){return handle(req,ctx,false);}
export function POST(req:NextRequest,ctx:Context){return handle(req,ctx,true);}
