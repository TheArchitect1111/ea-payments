'use client';
import {useState,type CSSProperties} from 'react';
import {principalPortalOrder} from '@/lib/factory-principal-presentation.mjs';
import s from './principal.module.css';
export type PortalDesign={headline:string;description:string;primaryColor:string;accentColor:string;bricks:{id:string;name:string;availability:string;requiredRole:string;href:string}[];presentation?:{layout:'sidebar'|'topbar';tone:'light'|'dark';density:'compact'|'comfortable'|'spacious';navigation:string[]}|null};
export type NativePreview={magnifi?:{template:string;fit:number;opportunity:number;acts:{id:string;title:string;body:string}[];roadmap:{phase:string;focus:string}[]}|null;dashboard:{draftCount:number;updateCount:number;captureCount:number;routedCount:number};records:{module:string;title:string;state:string;body?:string}[]};
function readableColor(hex:string){if(!/^#[a-f0-9]{6}$/i.test(hex))return '#173550';const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b>.179?'#111827':'#ffffff';}
const safeColor=(value:string,fallback:string)=>/^#[a-f0-9]{6}$/i.test(value)?value:fallback;
export default function PrincipalPortalPreview({portal,native,onVerify}:{portal:PortalDesign;native:NativePreview|null;onVerify:()=>void}){
 const [selected,setSelected]=useState('dashboard');
 const p=portal.presentation;
 const bricks=principalPortalOrder(portal.bricks,p) as PortalDesign['bricks'];
 const current=bricks.find(b=>b.id===selected)??bricks[0];
 const primary=safeColor(portal.primaryColor,'#173550'),accent=safeColor(portal.accentColor,'#c4a16a');
 const style={'--draft-primary':primary,'--draft-on-primary':readableColor(primary),'--draft-accent':accent,'--draft-on-accent':readableColor(accent)} as CSSProperties;
 const dashboard=current?.id==='dashboard';
 const items=native?.records.filter(r=>r.module===current?.id)??[];
 return <div className={s.portalFrame} data-layout={p?.layout??'sidebar'} data-tone={p?.tone??'light'} data-density={p?.density??'comfortable'} style={style}>
  <nav className={s.portalNav} aria-label="Draft portal modules">
   <div className={s.portalBrand}><span className={s.portalMark}>EA</span><span>Client workspace<small>Protected design preview</small></span></div>
   <div className={s.portalNavItems}>{bricks.map(b=><button key={b.id} type="button" aria-current={current?.id===b.id?'page':undefined} onClick={()=>setSelected(b.id)}>{b.name}</button>)}</div>
  </nav>
  <div className={s.portalMain}>
   <header className={s.portalTop}><span>Workspace / {current?.name??'Overview'}</span><span className={s.portalScope}>Internal draft</span></header>
   {dashboard?<><section className={s.portalWelcome}><p>YOUR WORKSPACE</p><h2>{portal.headline}</h2><p>{portal.description}</p></section>
    <section className={s.portalMetrics} aria-label="Native workflow evidence">
    {Object.entries({'Marketing drafts':native?.dashboard.draftCount,'Internal updates':native?.dashboard.updateCount,...(bricks.some(b=>b.id==='simplifi')?{'Captured opportunities':native?.dashboard.captureCount,'Routed for review':native?.dashboard.routedCount}:{})}).map(([label,value])=><article key={label}><span>{label}</span><strong>{value??'Not tested'}</strong><small>{value===undefined?'Verification pending':'Fictional test records'}</small></article>)}
    </section>
    <section className={s.portalActivity}><h3>Workspace activity</h3>
      {native?.records.length?native.records.map((r,i)=><div className={s.portalRecord} key={r.module+i}><div><strong>{r.title}</strong><small>{r.module}</small></div><span>{r.state}</span></div>):<p>No native workflow evidence recorded yet.</p>}
    </section>
    <section className={s.portalActivity}><h3>Explore your workspace</h3><div className={s.portalQuick}>{bricks.filter(b=>b.id!=='dashboard').map(b=><button type="button" key={b.id} onClick={()=>setSelected(b.id)}>{b.name}<span>Open module preview →</span></button>)}</div></section>
   </>:<section className={s.portalActivity}><h2>{current?.name??'Module'}</h2><p>Internal module preview. Live access and publication are disabled.</p>{items.length?items.map((r,i)=><article className={s.portalRecord} key={i}><div><strong>{r.title}</strong>{r.body&&<p>{r.body}</p>}</div><span>{r.state}</span></article>):<p>No verified records for this module.</p>}</section>}
   {current?.id==='simplifi'&&native?.magnifi&&<section className={s.portalActivity}><p className={s.eyebrow}>Magnifi · Fictional analysis</p><h2>{native.magnifi.template}</h2><p>EA fit {native.magnifi.fit}/100 · Opportunity {native.magnifi.opportunity}/100</p><p>Rule-based synthetic review. Not a published client report.</p>{native.magnifi.acts.map(a=><details className={s.detail} key={a.id}><summary>{a.title}</summary><p style={{whiteSpace:'pre-wrap'}}>{a.body}</p></details>)}<h3>Next 90 days</h3>{native.magnifi.roadmap.map(r=><p key={r.phase}><strong>{r.phase}</strong> · {r.focus}</p>)}</section>}
   <button type="button" className={s.portalAction} onClick={onVerify}>Review workflow verification</button>
  </div>
 </div>;
}
