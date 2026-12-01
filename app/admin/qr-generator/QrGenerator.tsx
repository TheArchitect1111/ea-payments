'use client';

import { useState } from 'react';
import { createQrArtwork, qrFilename } from '@/lib/bricks/ea-branded-qr';

type Artwork = Awaited<ReturnType<typeof createQrArtwork>>;

export default function QrGenerator() {
  const [label, setLabel] = useState('Efficiency Architects');
  const [destination, setDestination] = useState('https://efficiencyarchitects.online/');
  const [art, setArt] = useState<Artwork | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setArt(null);
    try { setArt(await createQrArtwork(destination)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not generate QR code.'); }
    finally { setBusy(false); }
  }

  function downloadSvg() {
    if (!art) return;
    const url = URL.createObjectURL(new Blob([art.svg], {type:'image/svg+xml'}));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = qrFilename(label, 'svg');
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <main style={{maxWidth: 620, margin:'0 auto', padding:24, color:'inherit'}}>
      <p>EA Bricks / Preview</p>
      <h1>Branded QR Generator</h1>
      <p>Generate a printable QR code from a website link. This first version encodes the link directly. Editable destinations and logo overlays are not yet enabled.</p>
      <form onSubmit={generate} style={{display:'grid',gap:12}}>
        <label htmlFor="qr-label">Client or campaign name</label>
        <input id="qr-label" value={label} onChange={e=>setLabel(e.target.value)} maxLength={80} disabled={busy} style={{padding:12,border:'1px solid #888',borderRadius:8,color:'#111',background:'#fff'}} />
        <label htmlFor="qr-url">Destination URL</label>
        <input id="qr-url" type="url" inputMode="url" required maxLength={512} value={destination} onChange={e=>{setDestination(e.target.value);setArt(null);setError('')}} disabled={busy} style={{padding:12,border:'1px solid #888',borderRadius:8,color:'#111',background:'#fff'}} />
        <button type="submit" disabled={busy} style={{padding:14,borderRadius:8,background:'#172b43',color:'#fff'}}>{busy?'Generating…':'Generate QR code'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {art && <section aria-live="polite" style={{display:'grid',gap:12,marginTop:24}}>
        <img src={art.png} alt={'QR code for '+art.destination} width={320} height={320} style={{width:'100%',maxWidth:320,height:'auto',background:'#fff'}} />
        <p style={{overflowWrap:'anywhere'}}>{art.destination}</p>
        <a href={art.png} download={qrFilename(label,'png')} style={{padding:12,textAlign:'center',border:'1px solid currentColor',borderRadius:8}}>Download PNG</a>
        <button type="button" onClick={downloadSvg} style={{padding:12,border:'1px solid currentColor',borderRadius:8}}>Download print-ready SVG</button>
      </section>}
    </main>
  );
}
