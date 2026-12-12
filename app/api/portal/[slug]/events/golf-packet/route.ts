import { NextResponse } from 'next/server';
import { requirePortalModule } from '@/lib/modules/portal-modules';
import {normalizeRole} from '@/lib/rbac';
import {staffPreviewScope,previewStore} from '@/lib/events/native-preview.mjs';
import {approvedGolfRelease,scopedGolfStore,verifiedGolfState} from '@/lib/events/golf-public-runtime.mjs';
import {roleAtLeast} from '@/lib/rbac';
import {buildGolfRoster,golfPacketHtml,golfRosterCsv} from '@/lib/events/golf-profile.mjs';
export const dynamic='force-dynamic';
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
 const production=process.env.VERCEL_ENV==='production';
 if(!production&&(process.env.VERCEL_ENV!=='preview'||process.env.EA_NATIVE_EVENTS_PREVIEW!=='1'))return new Response(null,{status:404});
 if(production&&!approvedGolfRelease())return new Response(null,{status:404});
 const {slug}=await params;
 const {session}=await requirePortalModule(slug,'events');
 if(!roleAtLeast(normalizeRole(session.role),'staff'))return new Response(null,{status:403});
 try{
 const release=production?approvedGolfRelease():null;
 if(production&&(!release||release.tenantId!==session.orgId||release.portalSlug!==slug))return new Response(null,{status:403});
 const scope=release?release.scope:staffPreviewScope({organizationId:session.orgId,role:normalizeRole(session.role),admitted:true});
 if(!scope||(!release&&process.env.EA_NATIVE_EVENTS_GOLF_PREVIEW!=='1'))return new Response(null,{status:403});
 const slots=release?release.slots:JSON.parse(process.env.EA_NATIVE_EVENTS_GOLF_SLOTS||'[]');
 const state=release?await verifiedGolfState(scopedGolfStore(release),release):await previewStore(scope).read(scope);
 const report=buildGolfRoster(state,scope,slots);
 const csv=new URL(req.url).searchParams.get('format')==='csv';
 return new Response(csv?golfRosterCsv(report):golfPacketHtml(report,{synthetic:!release}),{headers:{'Content-Type':csv?'text/csv; charset=utf-8':'text/html; charset=utf-8','Content-Disposition':csv?'attachment; filename="golf-roster.csv"':'attachment; filename="golf-packet.html"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"}});
 }catch{return NextResponse.json({ok:false,error:'Packet unavailable; verify approved slot configuration and storage'},{status:503});}
}
