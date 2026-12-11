import { NextRequest, NextResponse } from 'next/server';
import { adminApiUnauthorized, guardAdminApi } from '@/lib/api/admin-route';
import { renderStudioPdf, StudioPdfError } from '@/lib/studio/native-pdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_REQUEST = 5_200_000;

async function readBounded(req: NextRequest): Promise<unknown> {
  if (Number(req.headers.get('content-length') ?? '0') > MAX_REQUEST) throw new StudioPdfError('Request exceeds the document size limit.');
  const reader=req.body?.getReader();
  if(!reader) throw new StudioPdfError('Document payload required.');
  const chunks: Uint8Array[]=[];
  let size=0;
  try {
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>MAX_REQUEST){await reader.cancel();throw new StudioPdfError('Request exceeds the document size limit.');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
  catch{throw new StudioPdfError('Invalid document JSON.');}
}

export async function POST(req: NextRequest) {
  const auth=await guardAdminApi(req);
  if(!auth.ok)return adminApiUnauthorized(auth);
  const origin=req.headers.get('origin');
  if(origin&&origin!==req.nextUrl.origin)return NextResponse.json({ok:false,error:'Cross-origin PDF export denied.'},{status:403});
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return NextResponse.json({ok:false,error:'Expected application/json.'},{status:415});
  try {
    const input=await readBounded(req);
    const pdf=renderStudioPdf(input);
    const title=(input as {title:string}).title.replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,100)||'studio-document';
    return new NextResponse(new Uint8Array(pdf),{headers:{
      'Content-Type':'application/pdf',
      'Content-Disposition':'attachment; filename="'+title+'.pdf"',
      'Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff',
    }});
  } catch(error) {
    if(error instanceof StudioPdfError)return NextResponse.json({ok:false,error:error.message},{status:400});
    return NextResponse.json({ok:false,error:'PDF export failed.'},{status:500});
  }
}
