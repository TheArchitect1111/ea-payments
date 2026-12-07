import {handlers} from '@/src/bricks/ea-connect-digital-cards/handlers.mjs';
import {cardFeatureEnabled} from '@/src/bricks/ea-connect-digital-cards/runtime.mjs';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(req,{params}){
 if(!cardFeatureEnabled())return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 const {cardId}=await params;
 const destinations=new URL(req.url).searchParams.getAll('destination');
 const destination=destinations.length===1?destinations[0]:destinations.length===0?'card':null;
 try{return await handlers().published(cardId,'svg',destination)}catch{return new Response('Unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
}
