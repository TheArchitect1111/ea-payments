import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {requirePortalModule} from '@/lib/modules/portal-modules';
import {isFactorySyntheticSameOrigin} from '@/lib/factory-synthetic-project-access.mjs';
import {submitWelcomeKitSupport,welcomeKitOperationsEnabled} from '@/lib/client-delivery/welcome-kit-operations-store';
export const dynamic='force-dynamic',runtime='nodejs';
const schema=z.object({version:z.string().regex(/^[a-f0-9]{64}$/),category:z.enum(['missing-instructions','task-failed','access','security-privacy','commercial-contract']),taskIndex:z.number().int().min(0).max(99).optional()}).strict();
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(req:NextRequest,{params}:{params:Promise<{slug:string}>}){
 if(!welcomeKitOperationsEnabled())return json({error:'Unavailable'},404);
 if(!isFactorySyntheticSameOrigin(req))return json({error:'Origin denied'},403);
 const length=Number(req.headers.get('content-length'));
 if(!Number.isInteger(length)||length<1||length>2048)return json({error:'Invalid request'},400);
 const {slug}=await params;
 const {session,access}=await requirePortalModule(slug,'training');
 if(!session.orgId||!session.role||!session.email||!access.enabledModuleIds.has('training')||!access.enabledModuleIds.has('update-hub'))return json({error:'Unavailable'},404);
 const parsed=schema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return json({error:'Invalid issue details'},400);
 try{
  const result=await submitWelcomeKitSupport({organizationId:session.orgId,portalSlug:slug,role:session.role,email:session.email},parsed.data);
  if(result.state!=='accepted')return json({error:'Request confirmation unavailable. Use the approved support channel; avoid duplicate submissions.'},409);
  return json({state:'accepted',reference:'reference' in result?result.reference:undefined});
 }catch{return json({error:'Unable to confirm support request. Use your approved support channel.'},409);}
}
