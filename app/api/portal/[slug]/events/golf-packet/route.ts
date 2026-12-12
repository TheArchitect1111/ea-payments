import { NextResponse } from 'next/server';
import { requirePortalModule } from '@/lib/modules/portal-modules';
import {normalizeRole} from '@/lib/rbac';
import {staffPreviewScope,previewStore} from '@/lib/events/native-preview.mjs';
import {buildGolfRoster,golfPacketHtml,golfRosterCsv} from '@/lib/events/golf-profile.mjs';
export const dynamic='force-dynamic';
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 if(process.env.VERCEL_ENV!=='preview'||process.env.EA_NATIVE_EVENTS_PREVIEW!=='1')return new Response(null,{status:404});
 const {slug}=await params;
 const {session}=await requirePortalModule(slug,'events');
 const scope=staffPreviewScope({organizationId:session.orgId,role:normalizeRole(session.role),admitted:true});
 if(!scope||process.env.EA_NATIVE_EVENTS_GOLF_PREVIEW!=='1')return new Response(null,{status:403});
 try{
 const slots=JSON.parse(process.env.EA_NATIVE_EVENTS_GOLF_SLOTS||'[]');
 const report=buildGolfRoster(await previewStore(scope).read(scope),scope,slots);
 const csv=new URL(req.url).searchParams.get('format')==='csv';
 return new Response(csv?golfRosterCsv(report):golfPacketHtml(report),{headers:{'Content-Type':csv?'text/csv; charset=utf-8':'text/html; charset=utf-8','Content-Disposition':csv?'attachment; filename="synthetic-golf-roster.csv"':'attachment; filename="synthetic-golf-packet.html"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"}});
 }catch{return NextResponse.json({ok:false,error:'Packet unavailable; verify approved slot configuration and storage'},{status:503});}
}
