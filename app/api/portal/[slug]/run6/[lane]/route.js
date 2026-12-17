import {restoreDelivery} from '@/lib/run6/recovery.mjs';
import {legalDatabase,legalQuery} from '@/lib/trust-engine/native-agreement-store';
import {authorize,hash,orgFor,preview} from '@/lib/run6/scope.mjs';
import {connectLogo} from '@/lib/run6/connect.mjs';
import {reservation} from '@/lib/run6/booking.mjs';
import {checkout,sandbox} from '@/lib/run6/checkout.mjs';
import {resolveOfferingWorkflow} from '@/lib/ea-storefront/workflow';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const deny=status=>Response.json({error:'Unavailable'},{status});
export async function POST(req,{params}){
 if(process.env.VERCEL_ENV!=='preview')return deny(404);
 const {slug,lane}=await params;
 if(!['booking','payment','recovery','connect','tenant'].includes(lane))return deny(404);
 let scope,body,actor,tenantOperation;
 try{
  const release=preview();
  if(req.nextUrl.origin!==release.origin||req.headers.get('origin')!==release.origin)return deny(403);
  const input=await req.json();body=input.body;
  scope=authorize(input.authorization,lane,release);
  if(slug!=='ea-factory-preview-'+scope.tenant||!Array.isArray(scope.requests)||!scope.requests.includes(hash(body)))return deny(403);
  if(scope.identityMode!==undefined){
   if(lane!=='payment')return deny(403);
   const {authorizePaymentIdentity}=await import('@/lib/run6/payment-identity');
   actor=authorizePaymentIdentity(req,input.authorization,slug,body);
   if(!actor)return deny(403);
  }else{
  const {guardBrick}=await import('@/lib/bricks/access');
  const {modules,tenantOperation:operate}=await import('@/lib/run6/tenant');
  const {requirePortalSessionFromRequest}=await import('@/lib/auth/resolve-portal-session');
  const {findMembership}=await import('@/lib/memberships');
  const {findOrganizationByPortalSlug}=await import('@/lib/organizations');
  tenantOperation=operate;
  const realm=lane==='tenant'&&scope.module==='simplifi'?'simplifi':'portal';
  const session=await requirePortalSessionFromRequest(req,{realm});
  if(session?.realm!==realm||!session.email||!session.sub||session.slug!==slug||session.orgId!==orgFor(scope.tenant))return deny(403);
  if(hash(session.sub)!==scope.subjectHash)return deny(403);
  const org=await findOrganizationByPortalSlug(slug);
  const member=await findMembership(session.email,session.orgId);
  const roles=['booking','connect','tenant'].includes(lane)?['staff','admin','owner']:['owner'];
  if(org?.id!==session.orgId||org.status!=='Active'||member?.status!=='active'||member.role!==session.role||!roles.includes(session.role))return deny(403);
  const moduleId=lane==='tenant'?scope.module:({booking:'calendar',connect:'connect',payment:'billing',recovery:'billing'})[lane];
  if(lane==='tenant'&&!modules.includes(moduleId))return deny(403);
  if(realm==='simplifi'){
   const {isModuleEnabled}=await import('@/lib/modules/portal-modules');
   if(!await isModuleEnabled({orgId:org.id,slug,moduleId,role:session.role}))return deny(403);
  }else{
   const gate=await guardBrick(req,slug,moduleId,roles[0]);
   if(!gate.ok||gate.tenant.organizationId!==org.id||gate.session.sub!==session.sub)return deny(403);
  }
  actor={organizationId:org.id,clientId:'portal_'+slug,subject:session.sub,email:session.email};
  }
  if(lane==='payment'&&(!resolveOfferingWorkflow(body.offering)||scope.checkout!=='approved-test-only'))return deny(403);
 }catch{return deny(403)}
 try{
  if(lane==='tenant')return await tenantOperation({organizationId:actor.organizationId,portalSlug:slug},scope,body,actor);
  if(lane==='connect')return await connectLogo(legalQuery,actor,scope,body);
  if(lane==='recovery')return await restoreDelivery(await legalDatabase(),actor,scope,body);
  return lane==='booking'?await reservation(legalQuery,actor,body):await checkout(legalQuery,actor,scope,body,sandbox());
 }catch{return deny(503)}
}
