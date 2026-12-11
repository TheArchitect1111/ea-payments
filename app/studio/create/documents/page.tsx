'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { StudioPdfDocument } from '@/lib/studio/native-pdf';

type DraftPage = {heading:string;body:string};
const initial=[{heading:'A new document',body:'Native PDF export with selectable text and deliberate page boundaries.'},{heading:'The second page',body:'Each page is composed independently. Add pages, edit content, and download one PDF.'}];
function wrap(text:string,max:number):string[]{
  return text.split(/\r?\n/).flatMap(line=>{
    if(!line.trim())return [''];
    const result:string[]=[];
    let pending='';
    for(const word of line.trim().split(/\s+/)){
      if(word.length>max)throw new Error('A word is too long for the layout.');
      if(pending&&pending.length+1+word.length>max){result.push(pending);pending=word;}
      else pending+=(pending?' ':'')+word;
    }
    if(pending)result.push(pending);
    return result;
  });
}
function compose(title:string,pages:DraftPage[]):StudioPdfDocument{
  return {title,pages:pages.map((page,index)=>{
    const heading=wrap(page.heading,23),body=wrap(page.body,40);
    if(!page.heading.trim())throw new Error('Page '+(index+1)+' needs a heading.');
    if(heading.length>3||body.length>28)throw new Error('Page '+(index+1)+' has too much text. Move some to another page.');
    return {width:612,height:792,elements:[
      {kind:'rect',x:0,y:0,width:612,height:12,color:[0.004,0.129,0.412]},
      {kind:'text',x:48,y:40,text:'EFFICIENCY ARCHITECTS / DESIGN STUDIO',size:10,font:'bold',color:[0.004,0.129,0.412]},
      {kind:'text',x:48,y:92,text:heading.join('\n'),size:21,font:'serif',lineHeight:28,color:[0.004,0.129,0.412]},
      {kind:'rect',x:48,y:185,width:516,height:1,color:[0.7,0.75,0.82]},
      {kind:'text',x:48,y:215,text:body.join('\n'),size:12,lineHeight:18,color:[0.1,0.14,0.19]},
      {kind:'text',x:48,y:744,text:'PAGE '+(index+1)+' / '+pages.length,size:10,font:'bold',color:[0.004,0.129,0.412]},
    ]};
  })};
}
export default function DocumentsPage(){
  const [title,setTitle]=useState('Studio document');
  const [pages,setPages]=useState<DraftPage[]>(initial);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  async function download(spec:unknown){
    setBusy(true);setStatus('');
    try{
      const res=await fetch('/api/creative-studio/design-studio/pdf',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(spec)});
      if(!res.ok){const data=await res.json().catch(()=>null);throw new Error(data?.error||'Export unavailable. Check your Studio admin session.');}
      if(!res.headers.get('content-type')?.includes('application/pdf'))throw new Error('Server did not return a PDF.');
      const blob=await res.blob(),url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download=(res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1]||'studio-document.pdf');document.body.appendChild(a);a.click();a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setStatus('PDF downloaded.');
    }catch(err){setStatus(err instanceof Error?err.message:'PDF export failed.');}
    finally{setBusy(false);}
  }
  return <main className="min-h-screen bg-[#f4f1e9] p-6 md:p-12 text-[#111]">
    <div className="max-w-3xl mx-auto space-y-6">
      <Link href="/studio/create" className="text-sm underline">Back to Design Studio</Link>
      <h1 className="text-4xl font-serif">Native PDF workspace</h1>
      <p>Compose explicit document pages and export one downloadable PDF. For advanced art direction, import a structured Studio document specification.</p>
      <label className="block">Document title<input className="block w-full bg-white border rounded p-3" maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      {pages.map((page,i)=><section key={i} className="bg-white rounded border p-5 space-y-3">
        <div className="flex justify-between items-center"><h2 className="font-semibold">Page {i+1}</h2><button type="button" disabled={pages.length===1} onClick={()=>setPages(p=>p.filter((_,j)=>j!==i))}>Remove</button></div>
        <label className="block">Heading<input className="block w-full border rounded p-2" value={page.heading} onChange={e=>setPages(p=>p.map((v,j)=>j===i?{...v,heading:e.target.value}:v))}/></label>
        <label className="block">Body<textarea rows={6} className="block w-full border rounded p-2" value={page.body} onChange={e=>setPages(p=>p.map((v,j)=>j===i?{...v,body:e.target.value}:v))}/></label>
      </section>)}
      <div className="flex gap-3 flex-wrap"><button type="button" disabled={pages.length>=40||busy} onClick={()=>setPages(p=>[...p,{heading:'New page',body:''}])} className="border rounded px-4 py-3">Add page</button>
      <button type="button" disabled={busy} onClick={()=>{try{void download(compose(title,pages));}catch(err){setStatus(err instanceof Error?err.message:'Invalid document.');}}} className="bg-[#012169] text-white rounded px-4 py-3">Download PDF</button></div>
      <details className="border rounded p-4"><summary>Advanced Studio document specification (JSON)</summary><p className="text-sm my-3">Import explicit page dimensions and text, rectangle and JPEG elements. The server validates page bounds and file size.</p>
        <input aria-label="Import document specification" type="file" accept=".json,application/json" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{if(file.size>4400000)throw new Error('Document specification is too large.');await download(JSON.parse(await file.text()));}catch(err){setStatus(err instanceof Error?err.message:'Invalid document specification.');}finally{e.target.value='';}}}/>
      </details>
      <p role="status" aria-live="polite">{busy?'Exporting…':status}</p>
    </div>
  </main>;
}
