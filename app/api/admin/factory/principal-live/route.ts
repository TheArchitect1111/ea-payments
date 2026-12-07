import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {requireAdminActionFromRequest} from '@/lib/admin-session-guard';
import {isFactorySyntheticSameOrigin} from '@/lib/factory-synthetic-project-access.mjs';
import {livePrincipalEnabled} from '@/lib/ea-principal-live-policy';
import {resolveLivePrincipalContext,getLivePrincipal,executeLivePrincipal} from '@/lib/ea-principal-live';
export const runtime='nodejs',dynamic='force-dynamic',maxDuration=180;
const json=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store'}});
async function request(req:NextRequest){
 if(!livePrincipalEnabled())return json({error:'Unavailable'},404);
 if(req.method==='POST'&&!isFactorySyntheticSameOrigin(req))return json({error:'Origin denied'},403);
 const auth=await requireAdminActionFromRequest(req,'admin:manage');
 if(!auth.ok)return json({error:auth.error},auth.status);
 const q=req.nextUrl.searchParams;
 try{
  const c=await resolveLivePrincipalContext({organizationId:q.get('organizationId')||'',projectId:q.get('projectId')||''},auth.user.email);
  if(req.method==='GET')return json({review:await getLivePrincipal(c)});
  const action=z.enum(['assemble','approve','release']).parse(q.get('action'));
  const length=Number(req.headers.get('content-length'));
  if(!Number.isInteger(length)||length<1||length>(action==='assemble'?3400000:4096))return json({error:'Bounded request required'},413);
  const body=action==='assemble'?await req.formData():z.object({digest:z.string().regex(/^[a-f0-9]{64}$/),reviewed:z.boolean().optional()}).strict().parse(await req.json());
  return json({review:await executeLivePrincipal(c,action,body,req.headers.get('x-vercel-oidc-token')||undefined)});
 }catch(e){
  const message=e instanceof Error?e.message:'Operation unavailable';
  // Never return provider responses or credentials. Only explicitly safe domain errors.
  const safe=/^[A-Za-z][A-Za-z .;-]{1,150}$/.test(message)&&/required|mismatch|changed|unavailable|preserved|not ready|incomplete|disabled|immutable|denied|revoked|not verified|not active|unmapped|quarantined|running|conflict|removed|already/i.test(message)?message:'Operation blocked; review the authenticated project scope and release gates.';
  return json({error:safe},409);
 }
}
export const GET=request,POST=request;
