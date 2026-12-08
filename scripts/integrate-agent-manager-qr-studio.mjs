// Deterministic integration of already reviewed QR files into this isolated release.
// No client data, secrets, production writes or external service access.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const branch='ea/agent-manager-run2-20261208';
function edit(path,changes){
 let text=readFileSync(path,'utf8');
 for(const [from,to] of changes){if(!text.includes(from))throw Error('Expected integration anchor missing: '+path+' / '+from.slice(0,80));text=text.replace(from,to);}
 writeFileSync(path,text);
}
edit('src/bricks/ea-branded-qr/preview-db.mjs',[["const CONNECT_PREVIEW_BRANCH='feature/ea-branded-qr-20261201';","const CONNECT_PREVIEW_BRANCH='"+branch+"';"]]);
edit('app/admin/qr-generator/page.tsx',[
 ["import QrGenerator", "import {getAdminPageUser} from '@/lib/admin-page-auth';\nimport {adminCan} from '@/lib/admin-session-guard';\nimport QrGenerator"],
 ["export default function BrandedQrPreview()","export default async function BrandedQrPreview()"],
 ["if (process.env.VERCEL_ENV !== 'preview' && process.env.NODE_ENV !== 'development') notFound();","if (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== '"+branch+"') notFound();\n  const admin=await getAdminPageUser();\n  if(!admin || !adminCan(admin,'admin:manage'))notFound();"]
]);
edit('app/admin/qr-generator/QrGenerator.tsx',[
 ["export default function QrGenerator(){","export default function QrGenerator({staticOnly=false}:{staticOnly?:boolean}){"],
 ["useEffect(()=>{refresh().catch(e=>setError(String(e.message)));},[]);","useEffect(()=>{if(!staticOnly)refresh().catch(()=>setNotice('Saved campaigns are unavailable. You can still create static QR codes.'));},[staticOnly]);"],
 ["async function generateStatic(){setBusy(true);setError('');setArt(null);","async function generateStatic(){if(busy)return;setBusy(true);setError('');setNotice('');setArt(null);"],
 ["<p>EA Bricks / Protected Preview</p><h1>Branded QR Generator</h1>","<p>EA Bricks / Preview</p><h1>QR Studio</h1>"],
 ["<p>Create a branded QR, download it, and update a saved campaign without reprinting. Preview links are for testing only.</p>","<p>{staticOnly?'Create a QR code for any website, add your logo, and download it. Your logo and destination are processed on this device.':'Create a branded QR, download it, and update a saved campaign without reprinting. Preview campaign links are for testing only.'}</p>"],
 ["<section style={{display:'grid',gap:8,marginBottom:20}}>","{!staticOnly&&<section style={{display:'grid',gap:8,marginBottom:20}}>"],
 ["</section>\n  <form onSubmit={save}","</section>}\n  <form onSubmit={staticOnly?(event)=>{event.preventDefault();void generateStatic();}:save}"],
 ["<label htmlFor=\"qr-client\">Client name</label><input id=\"qr-client\" required maxLength={80} value={clientName} disabled={busy} onChange={e=>setClientName(e.target.value)} style={field}/>","{!staticOnly&&<><label htmlFor=\"qr-client\">Client name</label><input id=\"qr-client\" required maxLength={80} value={clientName} disabled={busy} onChange={e=>setClientName(e.target.value)} style={field}/></>}"],
 ["<label htmlFor=\"qr-label\">Campaign name</label>","<label htmlFor=\"qr-label\">{staticOnly?'QR name':'Campaign name'}</label>"],
 ["<label><input type=\"checkbox\" checked={active}","{!staticOnly&&<><label><input type=\"checkbox\" checked={active}"],
 ["Save campaign and generate'}</button>","Save campaign and generate'}</button></>}"],
 ["<button type=\"button\" disabled={busy} onClick={generateStatic} style={{padding:12,border:'1px solid currentColor',borderRadius:8}}>Generate static QR only</button>","<button type={staticOnly?'submit':'button'} disabled={busy} onClick={staticOnly?undefined:generateStatic} style={button}>{staticOnly?'Generate QR':'Generate static QR only'}</button>"],
 ["onChange={e=>setLabel(e.target.value)}","onChange={e=>{setLabel(e.target.value);setArt(null)}}"]
]);
edit('scripts/test-ea-branded-qr-hosted.mjs',[
 ["import {certifyQrPreview}","import {certifyQrPreview,qrFeatureEnabled}"],
 ["process.env.VERCEL_GIT_COMMIT_REF==='feature/ea-branded-qr-20261201'","process.env.VERCEL_GIT_COMMIT_REF==='"+branch+"'"],
 ["try {console.log('[EA-QR-HOSTED]',JSON.stringify(await certifyQrPreview()));}","try {if(!qrFeatureEnabled()){console.log('[EA-QR-HOSTED] NOT VERIFIED: preview campaign storage disabled');}else console.log('[EA-QR-HOSTED]',JSON.stringify(await certifyQrPreview()));}"]
]);
edit('app/admin/ea-factory/agent-manager/page.tsx',[
 ["process.env.VERCEL_GIT_COMMIT_REF !== 'ea/agent-manager-run1-20261208'","!['ea/agent-manager-run1-20261208','"+branch+"'].includes(process.env.VERCEL_GIT_COMMIT_REF||'')"],
 ["<a className=\"block min-h-12 rounded-lg border px-4 py-3 text-center text-sm font-medium\" href={repo+'/issues?q=is%3Aissue+%22EA+Assignment%22'}","{process.env.VERCEL_GIT_COMMIT_REF==='"+branch+"'&&<a className=\"block min-h-12 rounded-lg border px-4 py-3 text-center text-sm font-medium\" href=\"/admin/qr-generator\">Open QR Studio campaigns</a>}\n      <a className=\"block min-h-12 rounded-lg border px-4 py-3 text-center text-sm font-medium\" href={repo+'/issues?q=is%3Aissue+%22EA+Assignment%22'}"]
]);
mkdirSync('app/qr-studio',{recursive:true});
writeFileSync('app/qr-studio/page.tsx', "import {notFound} from 'next/navigation';\nimport QrGenerator from '../admin/qr-generator/QrGenerator';\nexport const dynamic='force-dynamic';\nexport default function QrStudio(){\n if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='"+branch+"')notFound();\n return <QrGenerator staticOnly/>;\n}\n");
const p=JSON.parse(readFileSync('package.json','utf8'));
p.scripts['test:ea-branded-qr']='node --import tsx --test tests/ea-branded-qr.test.mts';
if(!p.scripts.build.includes('next build'))throw Error('Expected build script');
p.scripts.build=p.scripts.build.replace('next build','npm run test:ea-branded-qr && node scripts/test-ea-branded-qr-hosted.mjs && next build');
writeFileSync('package.json',JSON.stringify(p,null,2)+'\n');
console.log('QR STUDIO INTEGRATION: PASS (static and campaign paths separated; Preview scope preserved)');
