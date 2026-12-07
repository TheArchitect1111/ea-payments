// Bounded reference-derived visual recipe. No executable code, HTML, remote assets or URLs.
const text=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[<>\u0000-\u001f]/.test(v)?v.trim():null;
const kinds=['about','services','process','proof','pricing','resources','contact'];
export function readPrincipalPresentation(value,surface){
 if(value==null)return null;
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid visual recipe');
 const layout=surface==='website'?['split','centered','immersive']:['sidebar','topbar'];
 if(!layout.includes(value.layout)||!['light','dark'].includes(value.tone)||!['compact','comfortable','spacious'].includes(value.density))throw Error('Invalid visual layout');
 const result={layout:value.layout,tone:value.tone,density:value.density};
 if(surface==='website'){
  if(!Array.isArray(value.sections)||value.sections.length>6)throw Error('Invalid website sections');
  const used=new Set();
  result.sections=value.sections.map(row=>{
   const title=text(row?.title,80),body=text(row?.body,240);
   if(!row||!kinds.includes(row.kind)||used.has(row.kind)||!title||!body)throw Error('Invalid website section');
   used.add(row.kind);return {kind:row.kind,title,body};
  });
  result.ctaLabel=text(value.ctaLabel,40)||'Explore workspace';
 }else{
  if(!Array.isArray(value.navigation)||value.navigation.length>10||value.navigation.some(id=>typeof id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(id)))throw Error('Invalid portal navigation');
  result.navigation=[...new Set(value.navigation)];
 }
 return result;
}
export function principalPortalOrder(bricks,presentation){
 const ids=bricks.map(b=>b.id);
 const observed=(presentation?.navigation??[]).filter(id=>ids.includes(id));
 return [...new Set(['dashboard',...observed,...ids])].filter(id=>ids.includes(id)).map(id=>bricks.find(b=>b.id===id));
}
export function buildPrincipalWebsiteDraft(base,brand,design){
 const p=design.presentation;
 if(!p)return base;
 const title=design.headline,subtitle=design.description;
 const content=[];
 const add=(type,props)=>content.push({type,props:{id:'principal-'+content.length,...props}});
 const sections=p.sections;
 const links=sections.map(row=>({label:row.title,href:'#principal-'+row.kind}));
 add('EASiteNav',{brand,brandNote:'',links,ctaLabel:p.ctaLabel,ctaHref:'#principal-contact'});
 add('EAHero',{variant:p.layout==='centered'?'companion':'threshold',eyebrow:brand,title,subtitle,ctaLabel:p.ctaLabel,ctaHref:'#principal-contact',imageUrl:'',focal:'center'});
 for(const row of sections){
  // Pricing and proof from screenshots are not verified business claims.
  const body=row.kind==='pricing'?'Pricing content requires business approval.':row.kind==='proof'?'Testimonials and outcome claims require independent verification.':row.body;
  add('EATextSection',{variant:'default',label:row.kind,title:row.title,body,accentValue:'',accentCaption:'',anchorId:'principal-'+row.kind,scale:'md'});
 }
 if(!sections.some(s=>s.kind==='contact'))add('EATextSection',{variant:'default',label:'Next step',title:'Explore the workspace',body:'Review the assembled portal in this protected Preview.',accentValue:'',accentCaption:'',anchorId:'principal-contact',scale:'md'});
 add('EASiteFooter',{brand,tagline:'Internal design draft',columns:[{title:'Explore',links}],address:'',note:'Fictional Preview only',returnLabel:'Back to top',returnHref:'#top'});
 return {root:{props:{title:brand,primaryColor:design.primaryColor,accentColor:design.accentColor}},content,zones:{}};
}

// Admin-only review projection, derived from persisted scoped native evidence.
export function principalNativeReview(project){
 const e=project?.state?.principalNativeBricks,a=project?.state?.principalAssembly;
 if(!e||e.version!==2||e.assemblyDigest!==a?.requestDigest||e.scope!=='sandbox-native-engine'||e.releaseAuthorized!==false||!e.dashboard||!e.records||!e.checks||!Object.values(e.checks).every(v=>v===true))return null;
 const records=Object.values(e.records);
 if(records.some(r=>r.organizationId!==project.organizationId||r.portalSlug!==project.portalSlug))return null;
 const dashboard={};
 for(const k of ['draftCount','updateCount','captureCount','routedCount']){
  if(!Number.isSafeInteger(e.dashboard[k])||e.dashboard[k]<0||e.dashboard[k]>20)return null;
  dashboard[k]=e.dashboard[k];
 }
 const m=e.magnifi;
 const capture=m&&e.records[m.captureId];
 const magnifi=m?.version===1&&m.scope==='synthetic-analysis-review'&&m.releaseAuthorized===false&&m.shared===false&&capture?.kind==='simplifi'&&capture.state==='routed'&&capture.outcome==='magnifi-review'&&Array.isArray(m.acts)&&m.acts.length===7&&Array.isArray(m.roadmap)&&m.roadmap.length===3?m:null;
 return {dashboard,magnifi,records:records.filter(r=>['amplifi','update-hub','simplifi'].includes(r.kind)&&typeof r.state==='string').map(r=>({module:r.kind,title:typeof r.title==='string'?r.title:typeof r.payload?.title==='string'?r.payload.title:'Internal test record',state:r.state,...(typeof r.body==='string'?{body:r.body.slice(0,1000)}:{})}))};
}
