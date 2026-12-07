import {NextRequest,NextResponse} from 'next/server';
import {resolveFactoryPreviewPrincipal} from '@/lib/factory-preview-identity';
import {isFactoryPreviewStorageEnabled,isFactorySyntheticSameOrigin,resolveFactoryWorkflowProjectId} from '@/lib/factory-synthetic-project-access.mjs';
import {factoryPreviewStoreFromEnvironment} from '@/lib/factory-synthetic-project-store-loader.mjs';
import {runClientWorkspace} from '@/lib/ea-client-workspace';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const respond=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
async function handle(request:NextRequest,submit:boolean){
 if(!isFactoryPreviewStorageEnabled()||process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED!=='1'||process.env.VERCEL_GIT_COMMIT_REF!=='ea/principal-execution-20261207')return respond({error:'Unavailable'},404);
 if(submit&&!isFactorySyntheticSameOrigin(request))return respond({error:'Origin denied'},403);
 const principal=resolveFactoryPreviewPrincipal(request,undefined,'client');
 if(!principal)return respond({error:'Client sign-in required'},401);
 const projectId=resolveFactoryWorkflowProjectId(request.nextUrl.searchParams.get('projectId'));
 if(!projectId)return respond({error:'Unavailable'},404);
 if(submit&&(await request.text())!=='')return respond({error:'No request body expected'},400);
 try{const store=await factoryPreviewStoreFromEnvironment();try{const result=await store.clientWorkspace(projectId,principal.portalSlug,{organizationId:principal.previewOrganizationId,actor:principal.actor},submit,runClientWorkspace);return result?respond({receipt:result.receipt}):respond({error:'Unavailable'},404)}finally{await store.close().catch(()=>{})}}catch{return respond({error:'Workspace unavailable'},403)}
}
export async function GET(request:NextRequest){return handle(request,false)}
export async function POST(request:NextRequest){return handle(request,true)}
