'use client';
import { useEffect, useState } from 'react';
import { createBrandedQrArtwork, normalizeQrLogo, qrFilename } from '@/lib/bricks/ea-branded-qr';
type Artwork=Awaited<ReturnType<typeof createBrandedQrArtwork>>;
type Campaign={id:string;client_name:string;label:string;destination:string;logo:string;active:boolean;revision:number;scans:string|number};
const endpoint='/api/admin/qr-campaigns';
const field={padding:12,border:'1px solid #888',borderRadius:8,color:'#111',background:'#fff',width:'100%'};
const button={padding:14,borderRadius:8,background:'#172b43',color:'#fff'};
async function request(method='GET',payload?:unknown){
 const response=await fetch(endpoint,{method,cache:'no-store',credentials:'same-origin',headers:payload?{'Content-Type':'application/json'}:undefined,body:payload?JSON.stringify(payload):undefined});
 const result=await response.json();if(!response.ok)throw Error(result.error||'Campaign storage unavailable.');return result;
}
export default function QrGenerator({staticOnly=false}:{staticOnly?:boolean}){
 const [campaigns,setCampaigns]=useState<Campaign[]>([]);
 const [selected,setSelected]=useState<Campaign|null>(null);
 const [clientName,setClientName]=useState('Efficiency Architects');
 const [label,setLabel]=useState('Website');
 const [destination,setDestination]=useState('https://efficiencyarchitects.online/');
 const [logo,setLogo]=useState('');
 const [active,setActive]=useState(true);
 const [art,setArt]=useState<Artwork|null>(null);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 const [available,setAvailable]=useState(false);
 async function refresh(){const result=await request();setCampaigns(result.campaigns);setAvailable(true);return result;}
 useEffect(()=>{if(!staticOnly)refresh().catch(()=>setNotice('Saved campaigns are unavailable. You can still create static QR codes.'));},[staticOnly]);
 function edit(c:Campaign|null){setSelected(c);setClientName(c?.client_name??'');setLabel(c?.label??'');setDestination(c?.destination??'');setLogo(c?.logo??'');setActive(c?.active??true);setArt(null);setError('');setNotice('');}
 async function save(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');setArt(null);
  try{
   const result=await request('POST',{id:selected?.id,revision:selected?.revision,clientName,label,destination,logo,active});
   const c=result.campaign as Campaign;setSelected(c);setCampaigns(prev=>[c,...prev.filter(p=>p.id!==c.id)]);
   setNotice(c.active?'Campaign saved. The same redirect link can be used after future edits.':'Campaign deactivated.');
   if(c.active)setArt(await createBrandedQrArtwork(result.origin+'/qr-go/'+c.id,c.logo));
  }catch(e){setError(e instanceof Error?e.message:'Save failed.');}
  finally{setBusy(false);}
 }
 async function generateStatic(){if(busy)return;setBusy(true);setError('');setNotice('');setArt(null);try{setArt(await createBrandedQrArtwork(destination,logo));setNotice('Static QR: the encoded URL cannot be edited after distribution.');}catch(e){setError(e instanceof Error?e.message:'Generation failed.');}finally{setBusy(false);}}
 function downloadSvg(){if(!art)return;const url=URL.createObjectURL(new Blob([art.svg],{type:'image/svg+xml'}));const a=document.createElement('a');a.href=url;a.download=qrFilename(label,'svg');document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <main style={{maxWidth:680,margin:'0 auto',padding:20,color:'inherit'}}>
  <p>EA Bricks / Preview</p><h1>QR Studio</h1>
  <p>{staticOnly?'Create a QR code for any website, add your logo, and download it. Your logo and destination are processed on this device.':'Create a branded QR, download it, and update a saved campaign without reprinting. Preview campaign links are for testing only.'}</p>
  {!staticOnly&&<section style={{display:'grid',gap:8,marginBottom:20}}>
   <h2>Client campaigns</h2>
   <button type="button" disabled={busy} onClick={()=>edit(null)} style={button}>New campaign</button>
   <button type="button" disabled={busy} onClick={()=>refresh().catch(e=>setError(e.message))}>Refresh scan counts</button>
   {campaigns.map(c=><button key={c.id} type="button" disabled={busy} onClick={()=>edit(c)} style={{padding:12,textAlign:'left',border:'1px solid currentColor',borderRadius:8}}>{c.client_name} / {c.label} · {c.active?'Active':'Disabled'} · {c.scans} redirect requests</button>)}
  </section>}
  <form onSubmit={staticOnly?(event)=>{event.preventDefault();void generateStatic();}:save} style={{display:'grid',gap:12}}>
   {!staticOnly&&<><label htmlFor="qr-client">Client name</label><input id="qr-client" required maxLength={80} value={clientName} disabled={busy} onChange={e=>setClientName(e.target.value)} style={field}/></>}
   <label htmlFor="qr-label">{staticOnly?'QR name':'Campaign name'}</label><input id="qr-label" required maxLength={80} value={label} disabled={busy} onChange={e=>{setLabel(e.target.value);setArt(null)}} style={field}/>
   <label htmlFor="qr-url">Destination URL</label><input id="qr-url" required type="url" inputMode="url" maxLength={512} value={destination} disabled={busy} onChange={e=>{setDestination(e.target.value);setArt(null)}} style={field}/>
   <label htmlFor="qr-logo">Client logo (optional)</label>
   <input id="qr-logo" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;setBusy(true);setError('');setArt(null);try{setLogo(await normalizeQrLogo(file))}catch(err){setError(err instanceof Error?err.message:'Invalid image.')}finally{setBusy(false)}}}/>
   {logo&&<><img src={logo} alt="Selected client logo" width={80} height={80}/><button type="button" disabled={busy} onClick={()=>{setLogo('');setArt(null)}}>Remove logo</button></>}
   {!staticOnly&&<><label><input type="checkbox" checked={active} disabled={busy} onChange={e=>{setActive(e.target.checked);setArt(null)}}/> Enable redirect</label>
   <button type="submit" disabled={busy||!available} style={button}>{busy?'Working…':selected?'Save changes and generate':'Save campaign and generate'}</button></>}
   <button type={staticOnly?'submit':'button'} disabled={busy} onClick={staticOnly?undefined:generateStatic} style={button}>{staticOnly?'Generate QR':'Generate static QR only'}</button>
  </form>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {art&&<section aria-live="polite" style={{display:'grid',gap:12,marginTop:24}}>
   <img src={art.png} alt={'QR code for '+art.destination} width={320} height={320} style={{width:'100%',maxWidth:320,height:'auto',background:'#fff'}}/>
   <p style={{overflowWrap:'anywhere'}}>{art.destination}</p>
   <a href={art.png} download={qrFilename(label,'png')} style={{padding:12,textAlign:'center',border:'1px solid currentColor',borderRadius:8}}>Download PNG</a>
   <button type="button" onClick={downloadSvg} style={{padding:12,border:'1px solid currentColor',borderRadius:8}}>Download print-ready SVG</button>
  </section>}
 </main>;
}
