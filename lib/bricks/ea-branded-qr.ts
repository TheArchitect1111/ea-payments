import QRCode from 'qrcode';

export function validateQrDestination(raw: string): string {
  const input = raw.trim();
  if (!input || input.length > 512 || /[\u0000-\u001f\u007f]/.test(input)) throw new Error('Enter a valid website link (up to 512 characters).');
  let url: URL;
  try { url = new URL(input); } catch { throw new Error('Enter a complete https:// or http:// link.'); }
  if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error('Only HTTP or HTTPS links without embedded credentials are supported.');
  if (url.href.length > 512) throw new Error('The normalized link is too long.');
  return url.href;
}

export function qrFilename(label: string, extension: 'png' | 'svg'): string {
  return (label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/g, '') || 'ea-qr') + '.' + extension;
}

export async function createQrArtwork(raw: string) {
  const destination = validateQrDestination(raw);
  const options = { errorCorrectionLevel: 'H' as const, margin: 4, scale: 12, color: { dark: '#000000', light: '#ffffff' } };
  const [png, svg] = await Promise.all([
    QRCode.toDataURL(destination, options),
    QRCode.toString(destination, { ...options, type: 'svg' }),
  ]);
  return { destination, png, svg };
}

/** Normalize user-selected raster artwork locally. Never embed arbitrary SVG or remote URLs. */
export async function normalizeQrLogo(file: File): Promise<string> {
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Choose a PNG, JPEG or WebP image under 5 MB.');
 const bitmap=await createImageBitmap(file);
 try {
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing unavailable.');
  const ratio=Math.min(128/bitmap.width,128/bitmap.height);
  const w=bitmap.width*ratio,h=bitmap.height*ratio;
  ctx.drawImage(bitmap,(128-w)/2,(128-h)/2,w,h);
  const data=canvas.toDataURL('image/png');if(data.length>100000)throw Error('Logo is too complex.');
  return data;
 }finally{bitmap.close();}
}
export function logoPlacement(modules:number){
 // Keep the white knockout below 15% of symbol width and away from finder patterns.
 let size=Math.max(1,Math.floor(modules*0.10));
 if(size%2!==modules%2)size=Math.max(1,size-1);
 return {size,start:4+(modules-size)/2};
}
export async function createBrandedQrSvg(raw:string,logo:string=''){
 const art=await createQrArtwork(raw);
 if(!logo)return art.svg;
 if(logo.length>100000||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(logo))throw Error('Invalid logo.');
 const modules=QRCode.create(art.destination,{errorCorrectionLevel:'H'}).modules.size;
 const {size,start}=logoPlacement(modules);
 const pad=size*0.1;
 const pixels=(modules+8)*12;
 return art.svg.replace('<svg ',`<svg width="${pixels}" height="${pixels}" xmlns:xlink="http://www.w3.org/1999/xlink" `).replace('</svg>',`<rect x="${start}" y="${start}" width="${size}" height="${size}" fill="#fff"/><image href="${logo}" xlink:href="${logo}" x="${start+pad}" y="${start+pad}" width="${size-2*pad}" height="${size-2*pad}" preserveAspectRatio="xMidYMid meet"/></svg>`);
}
export async function createBrandedQrArtwork(raw:string,logo:string=''){
 const art=await createQrArtwork(raw);
 if(!logo)return art;
 const svg=await createBrandedQrSvg(art.destination,logo);
 const modules=QRCode.create(art.destination,{errorCorrectionLevel:'H'}).modules.size;
 const img=new Image();
 const loaded=new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error('Logo render failed.'));});
 const src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
 try{
  img.src=src;await loaded;
  const canvas=document.createElement('canvas');canvas.width=(modules+8)*12;canvas.height=canvas.width;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing unavailable.');
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return {...art,svg,png:canvas.toDataURL('image/png')};
 }finally{URL.revokeObjectURL(src);}
}
