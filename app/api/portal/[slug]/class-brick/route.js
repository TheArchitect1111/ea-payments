import { openAcademyWorkspace } from '@/lib/class-brick/preview-runtime';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
export async function GET(req,{params}){
 try{const {slug}=await params;const a=await openAcademyWorkspace(req,slug);if(a.response)return a.response;return Response.json(await a.service.dashboard(),{headers})}
 catch{return Response.json({error:'Academy preview unavailable'},{status:503,headers})}
}
export async function POST(req,{params}){
 if(req.headers.get('origin')!==req.nextUrl.origin)return Response.json({error:'Origin denied'},{status:403,headers});
 if(!req.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'JSON required'},{status:415,headers});
 try{const {slug}=await params;const a=await openAcademyWorkspace(req,slug);if(a.response)return a.response;
 const raw=await req.text();if(raw.length>20000)return Response.json({error:'Request too large'},{status:413,headers});
 const body=JSON.parse(raw);const result=await a.service.execute(body);return Response.json({ok:true,result},{headers})}
 catch{return Response.json({error:'Request could not be completed'},{status:409,headers})}
}
