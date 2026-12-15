export async function runChecks({origin,deployment,commit:COMMIT,branch:BRANCH}){
if (!/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/.test(origin) ||
    !/^dpl_[A-Za-z0-9]+$/.test(deployment) || !/^[a-f0-9]{40}$/.test(COMMIT) ||
    !['ea/final-launch-evidence-20261213','ea/final-release-preview-20261205','ea/dual-launch-integration-20261215'].includes(BRANCH)) return;
const tenants = [
  {name:'alpha', organizationId:'recEaFactoryPreviewAlpha', projectId:'proj-syn-alpha-bricks-20261212-e886edb4', sha256:'d49d0df91a6418c8fbb01b47686203acfc2408e4876bd534975795b8e5abdf32'},
  {name:'beta', organizationId:'recEaFactoryPreviewBeta', projectId:'proj-syn-beta-bricks-20261212-e886edb4', sha256:'d51406d5637cebcd3e20d34812d1c4098d7149d5e45419ade233112e646f532b'},
].map(t=>({...t, slug:`ea-factory-preview-${t.name}`}));
const api=(t, id=t.projectId)=>`/api/portal/${t.slug}/factory-projects/${id}/delivery`;
const pagePath=t=>`/factory-preview/delivery/${t.slug}/${t.projectId}`;
const t=tenants.find(x=>location.pathname===pagePath(x));
if(location.origin!==origin||window!==window.top||!t)return;
const other=tenants.find(x=>x!==t), trace=crypto.randomUUID(), checks={}, requests=[], files={};
if(document.getElementById('ea646-progress'))return;
const box=document.createElement('aside');
box.id='ea646-progress';box.setAttribute('role','status');
box.style.cssText='position:fixed;top:12px;right:12px;max-width:85vw;z-index:2147483647;background:#102744;color:white;padding:16px;border-radius:12px;font:16px system-ui';
document.body.append(box);
let phase='build-pin';
const show=message=>box.textContent='EA · '+t.name.toUpperCase()+' · '+message;
const verify=ok=>{if(!ok)throw Error('mismatch')};
const hash=async raw=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),v=>v.toString(16).padStart(2,'0')).join('');
async function get(path,status=200){
 const r=await fetch(origin+path,{credentials:'same-origin',cache:'no-store',redirect:'error',mode:'same-origin',signal:AbortSignal.timeout(20000)});
 requests.push({path,status:r.status,requestId:r.headers.get('x-vercel-id')});
 verify(r.status===status&&/^application\/json\b/.test(r.headers.get('content-type')||''));return r.json();
}
async function record(observed){
 const path=trace+'-'+phase+'.json';
 const raw=JSON.stringify({trace,tenant:t.name,projectId:t.projectId,commit:COMMIT,deployment,origin,name:phase,at:new Date().toISOString(),requests:requests.splice(0),observed});
 files[path]=raw;checks[phase]={status:'PASS',path,sha256:await hash(raw)};
}
async function render(width,a){
 const f=document.createElement('iframe');
 f.style.cssText='position:fixed;top:0;left:0;border:0;max-width:none;width:'+width+'px;height:900px;opacity:0;pointer-events:none';
 f.title='EA layout test';f.setAttribute('aria-hidden','true');
 try{
  await new Promise((resolve,reject)=>{const tid=setTimeout(()=>reject(Error('timeout')),30000);f.onload=()=>{clearTimeout(tid);resolve()};f.src=origin+pagePath(t);document.body.append(f)});
  const w=f.contentWindow,doc=f.contentDocument;
  verify(w.location.href===origin+pagePath(t)&&w.innerWidth===width);
  await doc.fonts.ready;
  const h=doc.querySelector('main h1'),arts=[...doc.querySelectorAll('main article')];
  verify(h&&h.innerText===a.title&&h.getBoundingClientRect().height>0&&arts.length===a.documents.length);
  for(const [i,x] of arts.entries()){
   verify(x.querySelector('h2').textContent===a.documents[i].title&&x.querySelector('p').textContent===a.documents[i].body);
   verify(x.getBoundingClientRect().width>0&&x.scrollWidth<=x.clientWidth+1);
  }
  verify(doc.documentElement.scrollWidth<=width+1);
  await record({width:w.innerWidth,scrollWidth:doc.documentElement.scrollWidth,documentCount:arts.length,contentMatched:true});
 }finally{f.remove()}
}
try{
 show('Checking release');
 const b=await get('/api/ops/build-info');verify(b.commitSha===COMMIT&&b.branch===BRANCH&&b.environment==='preview');await record({commit:b.commitSha,branch:b.branch,environment:b.environment});
 phase='client-session';
 const s=await get('/api/factory-preview/session');verify(s.realm==='client'&&s.organizationId===t.organizationId&&s.portalSlug===t.slug);
 await record({realm:s.realm,organizationId:s.organizationId,slug:s.portalSlug});
 phase='published-hash-and-maintenance';
 const d=(await get(api(t))).delivery;
 verify(typeof d.artifact==='string'&&d.status==='published'&&d.sha256===t.sha256&&await hash(d.artifact)===t.sha256&&d.maintenance?.sha256===t.sha256&&d.maintenance.status==='verified');
 const a=JSON.parse(d.artifact);verify(a.projectId===t.projectId&&a.title&&Array.isArray(a.documents)&&a.documents.length&&a.report.sourceCount===a.documents.length&&a.documents.every(x=>x.visibility==='member'&&typeof x.title==='string'&&typeof x.body==='string'));
 await record({computed:await hash(d.artifact),maintenance:d.maintenance.sha256,status:d.maintenance.status});
 phase='cross-tenant-and-foreign-project-denied';
 for(const path of [api(other),api(t,other.projectId)]){const denial=await get(path,404);verify(denial.error==='Delivery not found.'&&Object.keys(denial).length===1)}
 await record({denials:2});
 for(const width of [390,1440]){phase='delivery-viewport-'+width;show('Checking '+width+' px');await render(width,a)}
 verify(Object.keys(checks).length===6);
 const cell={cell:t.name+'/client',tenant:t.name,projectId:t.projectId,deliverySha256:t.sha256,status:'PASS',scope:'hosted',trace,completedAt:new Date().toISOString(),checks};
 const url=URL.createObjectURL(new Blob([JSON.stringify({origin,deployment,commit:COMMIT,cell,files})],{type:'application/json'}));
 show('6/6 client checks passed · ');
 const link=document.createElement('a');link.href=url;link.download='EA-646-'+t.name+'.json';link.textContent='Save result';link.style.cssText='color:white;text-decoration:underline';box.append(link);
}catch{show('Stopped at '+phase+' · '+Object.keys(checks).length+'/6 complete')}
}
