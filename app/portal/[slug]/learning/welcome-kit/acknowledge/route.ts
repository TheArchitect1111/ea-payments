import {NextRequest,NextResponse} from 'next/server';
import {requirePortalModule} from '@/lib/modules/portal-modules';
import {isFactorySyntheticSameOrigin} from '@/lib/factory-synthetic-project-access.mjs';
import {acknowledgeWelcomeKit} from '@/lib/client-delivery/welcome-kit-acknowledgment-store';
export const dynamic='force-dynamic',runtime='nodejs';
export async function POST(req:NextRequest,{params}:{params:Promise<{slug:string}>}){
 if(!isFactorySyntheticSameOrigin(req))return NextResponse.json({error:'Origin denied'},{status:403});
 const {slug}=await params;
 const {session}=await requirePortalModule(slug,'training');
 if(!session.orgId||!session.role||!session.email)return NextResponse.json({error:'Unavailable'},{status:404});
 const length=Number(req.headers.get('content-length'));
 if(!Number.isInteger(length)||length<1||length>2048)return NextResponse.json({error:'Invalid request'},{status:400});
 const body=await req.json().catch(()=>null);
 if(typeof body?.version!=='string'||! /^[a-f0-9]{64}$/.test(body.version))return NextResponse.json({error:'Invalid guide version'},{status:400});
 try{
  await acknowledgeWelcomeKit({tenant:{organizationId:session.orgId,portalSlug:slug},role:session.role,email:session.email},body.version);
  return NextResponse.json({acknowledged:true},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({error:'Receipt unavailable. Reload your current guide and try again.'},{status:409});}
}
