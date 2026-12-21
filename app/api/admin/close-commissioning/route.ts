import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {requireEACPAdminAction} from '@/lib/eacp-admin-access';
import {readEACPStore,updateEACPStore,EACPStoreConflictError} from '@/lib/eacp-store';
import {resolvePublisherScope} from '@/lib/discovery/publisher-rehearsal.mjs';
import {closeCommissioningEnabled,readCloseCommissioning,persistCloseCommissioning} from '@/lib/close-commissioning.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const id=z.string().regex(/^publisher-[a-z0-9-]{1,72}$/);
const commands=z.discriminatedUnion('action',[
  z.object({action:z.literal('prepare'),proposalId:id}).strict(),
  z.object({action:z.literal('approve'),proposalId:id,termsSha256:z.string().regex(/^[a-f0-9]{64}$/),acceptSyntheticAgreement:z.literal(true)}).strict()
]);
const reply=(data:Record<string,unknown>,status=200)=>NextResponse.json({...data,deliveryEnabled:false,fulfillmentAuthorized:false},{status,headers:{'Cache-Control':'private, no-store'}});
const unavailable=(req:NextRequest)=>!closeCommissioningEnabled(process.env)||req.nextUrl.origin!=='https://'+process.env.VERCEL_URL;
function fail(error:unknown){
  if(error instanceof EACPStoreConflictError)return reply({error:'CLOSE_STORE_CONFLICT_RELOAD'},409);
  const e=error as {code?:string;status?:number};
  if(typeof e?.code==='string'&&/^(CLOSE_|PUBLISHER_PILOT_)[A-Z_]+$/.test(e.code)&&[400,403,404,409,503].includes(e.status??0))
    return reply({error:e.code},e.status);
  return reply({error:'CLOSE_COMMISSIONING_UNAVAILABLE'},503);
}
export async function GET(req:NextRequest){
  if(unavailable(req))return reply({error:'CLOSE_COMMISSIONING_NOT_AVAILABLE'},404);
  try{
    const auth=await requireEACPAdminAction(req);
    if(!auth.ok)return reply({error:auth.error},auth.status);
    const scope=resolvePublisherScope(auth.context,process.env);
    const proposalId=id.safeParse(req.nextUrl.searchParams.get('proposalId'));
    if(!proposalId.success)return reply({error:'CLOSE_COMMISSIONING_COMMAND_INVALID'},400);
    const record=readCloseCommissioning({state:await readEACPStore(auth.context),scope,approvedAccount:process.env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID,proposalId:proposalId.data});
    return reply({record});
  }catch(error){return fail(error);}
}
export async function POST(req:NextRequest){
  if(unavailable(req))return reply({error:'CLOSE_COMMISSIONING_NOT_AVAILABLE'},404);
  if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'CLOSE_SAME_ORIGIN_REQUIRED'},403);
  try{
    const auth=await requireEACPAdminAction(req);
    if(!auth.ok)return reply({error:auth.error},auth.status);
    const scope=resolvePublisherScope(auth.context,process.env);
    const raw=await req.text();
    if(raw.length>2048)return reply({error:'CLOSE_COMMAND_TOO_LARGE'},413);
    let value:unknown;
    try{value=JSON.parse(raw);}catch{return reply({error:'CLOSE_COMMISSIONING_COMMAND_INVALID'},400);}
    const command=commands.safeParse(value);
    if(!command.success)return reply({error:'CLOSE_COMMISSIONING_COMMAND_INVALID'},400);
    const record=await persistCloseCommissioning({scope,approvedAccount:process.env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID,input:command.data,
      read:()=>readEACPStore(auth.context),update:(mutator:Parameters<typeof updateEACPStore>[0])=>updateEACPStore(mutator,auth.context)});
    return reply({record});
  }catch(error){return fail(error);}
}
