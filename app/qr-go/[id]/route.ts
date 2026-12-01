import { NextResponse } from 'next/server';
import { resolveCampaign, qrFeatureEnabled } from '@/src/bricks/ea-branded-qr/repository.mjs';
import { validateQrDestination } from '@/lib/bricks/ea-branded-qr';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
 if(!qrFeatureEnabled())return new NextResponse('Not found',{status:404,headers});
 try{const destination=await resolveCampaign((await params).id);if(!destination)return new NextResponse('Not found',{status:404,headers});return NextResponse.redirect(validateQrDestination(destination),{status:302,headers});}
 catch{return new NextResponse('Link temporarily unavailable',{status:503,headers});}
}
export async function HEAD(){return new NextResponse(null,{status:405,headers:{Allow:'GET','Cache-Control':'no-store'}});}
