'use client';
import {useState} from 'react';
import {createBrandedQrArtwork,normalizeQrLogo,qrFilename} from '@/lib/bricks/ea-branded-qr';
type Artwork=Awaited<ReturnType<typeof createBrandedQrArtwork>>;
const field={padding:12,border:'1px solid #888',borderRadius:8,color:'#111',background:'#fff',width:'100%',boxSizing:'border-box' as const};
const button={padding:14,borderRadius:8,background:'#172b43',color:'#fff'};
export default function QrStudio(){
 const [label,setLabel]=useState('Website'),[destination,setDestination]=useState('https://efficiencyarchitects.online/'),[logo,setLogo]=useState(''),[art,setArt]=useState<Artwork|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 async function generate(){if(busy)return;setBusy(true);setError('');setNotice('');setArt(null);try{setArt(await createBrandedQrArtwork(destination,logo));setNotice('Static QR: the encoded URL cannot be edited after distribution.');}catch(e){setError(e instanceof Error?e.message:'Generation failed.');}finally{setBusy(false);}}
 function downloadSvg(){if(!art)return;const url=URL.createObjectURL(new Blob([art.svg],{type:'image/svg+xml'}));const a=document.createElement('a');a.href=url;a.download=qrFilename(label,'svg');document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <main style={{maxWidth:680,margin:'0 auto',padding:20,color:'inherit'}}><p>EA Bricks</p><h1>QR Studio</h1><p>Create a QR code for a website, add your logo, and download it. Your logo and destination are processed on this device.</p>
 <form onSubmit={event=>{event.preventDefault();void generate();}} style={{display:'grid',gap:12}}>
 <label htmlFor="qr-label">QR name</label><input id="qr-label" required maxLength={80} value={label} disabled={busy} onChange={e=>{setLabel(e.target.value);setArt(null);}} style={field}/>
 <label htmlFor="qr-url">Destination URL</label><input id="qr-url" required type="url" inputMode="url" maxLength={512} value={destination} disabled={busy} onChange={e=>{setDestination(e.target.value);setArt(null);}} style={field}/>
 <label htmlFor="qr-logo">Client logo (optional)</label><input id="qr-logo" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;setBusy(true);setError('');setArt(null);try{setLogo(await normalizeQrLogo(file));}catch(err){setError(err instanceof Error?err.message:'Invalid image.');}finally{setBusy(false);}}}/>
 {logo&&<><img src={logo} alt="Selected client logo" width={80} height={80}/><button type="button" disabled={busy} onClick={()=>{setLogo('');setArt(null);}}>Remove logo</button></>}
 <button type="submit" disabled={busy} style={button}>Generate QR</button></form>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {art&&<section aria-live="polite" style={{display:'grid',gap:12,marginTop:24}}><img src={art.png} alt={'QR code for '+art.destination} width={320} height={320} style={{width:'100%',maxWidth:320,height:'auto',background:'#fff'}}/><p style={{overflowWrap:'anywhere'}}>{art.destination}</p><a href={art.png} download={qrFilename(label,'png')} style={{padding:12,textAlign:'center',border:'1px solid currentColor',borderRadius:8}}>Download PNG</a><button type="button" onClick={downloadSvg} style={{padding:12,border:'1px solid currentColor',borderRadius:8}}>Download print-ready SVG</button></section>}
 </main>;
}
