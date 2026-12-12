import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {requireAdminActionFromRequest} from '@/lib/admin-session-guard';
import {isFactorySyntheticSameOrigin} from '@/lib/factory-synthetic-project-access.mjs';
import {executeWelcomeKitPublication,welcomeKitPublicationEnabled,listWelcomeKitReviews} from '@/lib/client-delivery/welcome-kit-publication-store';
export const runtime='nodejs',dynamic='force-dynamic',maxDuration=60;
const schema=z.object({organizationId:z.string().regex(/^rec[A-Za-z0-9]{3,}$/),projectId:z.string().regex(/^[A-Za-z0-9-]{3,96}$/),role:z.enum(['owner','admin','manager','staff','viewer','guest']),artifactId:z.string().regex(/^[A-Za-z0-9._:-]{1,150}$/),contentHash:z.string().regex(/^[a-f0-9]{64}$/),action:z.enum(['prepare','approve']),reviewed:z.boolean().optional()}).strict();
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:NextRequest){
 if(!welcomeKitPublicationEnabled())return json({error:'Unavailable'},404);
 if(!isFactorySyntheticSameOrigin(req))return json({error:'Origin denied'},403);
 const auth=await requireAdminActionFromRequest(req,'admin:manage');
 if(!auth.ok)return json({error:auth.error},auth.status);
 const length=Number(req.headers.get('content-length'));
 if(!Number.isInteger(length)||length<1||length>4096)return json({error:'Bounded request required'},413);
 const parsed=schema.safeParse(await req.json().catch(()=>null));
 if(!parsed.success)return json({error:'Invalid welcome kit review request'},400);
 try{return json(await executeWelcomeKitPublication(parsed.data,auth.user.email));}
 catch{return json({error:'Welcome kit blocked. Verify the exact approved release, independent reviewer and durable storage.'},409);}
}

export async function GET(req:NextRequest){
 if(!welcomeKitPublicationEnabled())return json({error:'Unavailable'},404);
 const auth=await requireAdminActionFromRequest(req,'admin:manage');
 if(!auth.ok)return json({error:auth.error},auth.status);
 const scope=schema.pick({organizationId:true,projectId:true}).safeParse({organizationId:req.nextUrl.searchParams.get('organizationId'),projectId:req.nextUrl.searchParams.get('projectId')});
 if(!scope.success)return json({error:'Invalid project scope'},400);
 try{return json(await listWelcomeKitReviews(scope.data,auth.user.email));}
 catch{return json({error:'No verified release available for review'},409);}
}
