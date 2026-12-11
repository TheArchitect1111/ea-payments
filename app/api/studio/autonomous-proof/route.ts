import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminApiUnauthorized, guardAdminApi } from '@/lib/api/admin-route';
import { proofRequestSchema } from '@/lib/studio/autonomous-proof';
import { runLiveStudioProof } from '@/lib/studio/live-autonomous-proof';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=300;
const LIMIT=4_400_000;
export async function POST(req:NextRequest){
 const auth=await guardAdminApi(req);
 if(!auth.ok)return adminApiUnauthorized(auth);
 if(req.headers.get('origin')&&req.headers.get('origin')!==req.nextUrl.origin)return NextResponse.json({error:'Cross-origin request denied'},{status:403});
 if(!req.headers.get('content-type')?.startsWith('application/json'))return NextResponse.json({error:'JSON required'},{status:415});
 if(Number(req.headers.get('content-length')||0)>LIMIT)return NextResponse.json({error:'Proof too large'},{status:413});
 try{
  const reader=req.body?.getReader();
  if(!reader)return NextResponse.json({error:'Request body required'},{status:400});
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>LIMIT){await reader.cancel();return NextResponse.json({error:'Proof too large'},{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
  const parsed=proofRequestSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  if(!parsed.success)return NextResponse.json({error:'Invalid proof request',issues:parsed.error.issues.map(i=>({path:i.path,message:i.message}))},{status:400});
  // Asset bytes are supplied by the authorized administrator for this isolated proof only.
  const requestId=randomUUID();
  const result=await runLiveStudioProof(parsed.data,{requestId,actor:{type:'admin',id:String(auth.user.email||auth.user.orgId||'studio-admin')},route:'studio/autonomous-proof'});
  if(result.status!=='AWAITING_FOUNDER_APPROVAL')return NextResponse.json({requestId,...result},{status:422,headers:{'Cache-Control':'private, no-store'}});
  const {pdf,document:_document,...evidence}=result;
  // Actual artifact and evidence only; never publishes or modifies production state.
  return NextResponse.json({requestId,...evidence,pdfBase64:pdf.toString('base64')},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({error:'Autonomous proof could not run; verify provider and rasterizer readiness.',productionAllowed:false},{status:503});}
}
