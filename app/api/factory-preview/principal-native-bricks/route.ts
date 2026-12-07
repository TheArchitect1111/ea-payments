import {NextRequest,NextResponse} from 'next/server';
import {requireFactoryPreviewAdminScope} from '@/lib/factory-preview-admin-scope';
import {isFactoryPreviewStorageEnabled,isFactorySyntheticSameOrigin} from '@/lib/factory-synthetic-project-access.mjs';
import {factoryPreviewStoreFromEnvironment} from '@/lib/factory-synthetic-project-store-loader.mjs';
import {MODULE_IDS,CHASSIS_STANDARD_MODULE_IDS} from '@/lib/modules/registry';
import {runPrincipalNativeBrickAcceptance} from '@/lib/ea-principal-native-bricks';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const response=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 if(!isFactoryPreviewStorageEnabled()||process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED!=='1'||process.env.VERCEL_GIT_COMMIT_REF!=='ea/principal-execution-20261207')return response({error:'Unavailable'},404);
 if(!isFactorySyntheticSameOrigin(request))return response({error:'Origin denied'},403);
 const auth=await requireFactoryPreviewAdminScope(request);
 if(!auth.ok)return response({error:auth.error},auth.status);
 const id=request.nextUrl.searchParams.get('projectId')??'';
 if(!/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(id))return response({error:'Invalid project'},400);
 // Fixed internal operation; no supplied data, module IDs or action instructions.
 if(request.headers.get('content-length')&&request.headers.get('content-length')!=='0')return response({error:'No request body expected'},400);
 const scope={organizationId:auth.scope.previewOrganizationId,actor:auth.scope.actor};
 try{
  const store=await factoryPreviewStoreFromEnvironment();
  try{
   const result=await store.applyPrincipalNativeBricks(id,scope,[...MODULE_IDS],[...CHASSIS_STANDARD_MODULE_IDS],runPrincipalNativeBrickAcceptance);
   if(!result)return response({error:'Project unavailable'},404);
   if(!result.evidence)return response({error:result.status},409);
   console.info('[principal-native-bricks] verified',{projectId:id,status:result.status,revision:result.revision});
   return response({status:result.status,revision:result.revision,checks:result.evidence.checks,pending:result.evidence.pending,dashboard:result.evidence.dashboard,releaseAuthorized:false});
  }finally{await store.close().catch(()=>{});}
 }catch(error){console.warn('[principal-native-bricks] blocked',{projectId:id,name:error instanceof Error?error.name:'Unknown'});return response({error:'Native Brick acceptance blocked. Inspect certified module admission and scoped project state.'},409);}
}
