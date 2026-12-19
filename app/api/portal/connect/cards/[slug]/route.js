import {handlers} from '@/src/bricks/ea-connect-digital-cards/handlers.mjs';
import {cardFeatureEnabled} from '@/src/bricks/ea-connect-digital-cards/runtime.mjs';
export const dynamic='force-dynamic';
export const runtime='nodejs';
async function execute(req,{params}){
 const {slug}=await params;
 if(!cardFeatureEnabled(slug))return Response.json({error:'Unavailable'},{status:404,headers:{'Cache-Control':'no-store'}});
 try{return await handlers().owned(req,slug)}catch{return Response.json({error:'Unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})}
}
export const GET=execute;
export const POST=execute;
