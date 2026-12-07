'use client';
import {useEffect,useState} from 'react';
const empty={name:'',title:'',organization:'',phone:'',email:'',website:'',showPhone:false,showEmail:false,showWebsite:false};
const style={padding:13,border:'1px solid #64748b',borderRadius:8,fontSize:16,width:'100%',boxSizing:'border-box'};
const primary={padding:14,background:'#163c32',color:'white',borderRadius:10,border:0,fontWeight:600,cursor:'pointer'};
export default function CardEditor({slug}){
 const [card,setCard]=useState(null),[fields,setFields]=useState(empty),[status,setStatus]=useState('Loading your card…'),[busy,setBusy]=useState(true),[ready,setReady]=useState(false),[dirty,setDirty]=useState(false);
 const [qrDestination, setQrDestination] = useState('card');
 const endpoint='/api/portal/connect/cards/'+encodeURIComponent(slug);
 async function reload(){
 setBusy(true);setReady(false);
 try{const res=await fetch(endpoint,{cache:'no-store',credentials:'same-origin'});const data=await res.json();if(!res.ok)throw Error(data.error||'Unavailable');setCard(data.card);setFields(data.card?.draft??empty);setDirty(false);setReady(true);setStatus(data.card?'Your saved draft is ready.':'Create your first card.')}
 catch{setStatus('Card storage is unavailable. No changes have been made.');}finally{setBusy(false)}
 }
 useEffect(()=>{reload()},[slug]);
 function change(k,v){setFields(f=>({...f,[k]:v}));setDirty(true)}
 async function mutate(action){
 if(!ready||busy)return;
 if(action==='publish'&&dirty){setStatus('Save your draft before publishing.');return}
 setBusy(true);
 try{
 const body={action,revision:card?.revision??0,...(card?{id:card.id}:{}),...(['create','save'].includes(action)?{fields}: {})};
 const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)});
 const data=await res.json();
 if(!res.ok||!data.card){if(res.status===409){setReady(false);throw Error('A newer revision exists. Reload before editing.')}throw Error(data.error||'Card change not saved.')}
 setCard(data.card);setFields(data.card.draft);setDirty(false);setStatus(action==='publish'?'Card published.':action==='unpublish'?'Card unpublished.':'Draft saved.');
 }catch(e){setStatus(e.message||'Card change not saved.')}finally{setBusy(false)}
 }
 const href=card?.published?'/connect/card/'+card.id:null;
 const qrQuery = qrDestination === 'contact' ? '?destination=contact' : '';
 return <main style={{display:'grid',gap:20,maxWidth:650,margin:'auto',padding:20,fontFamily:'system-ui,sans-serif',color:'#17251f'}}>
 <header><p style={{fontWeight:700,letterSpacing:1,color:'#163c32'}}>EA CONNECT</p><h1>My digital card</h1><p>Share your details on your terms. Only fields you explicitly select will be public.</p><p style={{color:'#475569',fontSize:13}}>Restricted Preview: use fictional contact information only.</p></header>
 <p role="status" aria-live="polite">{status}</p>
 {!ready&&!busy&&<button type="button" style={primary} onClick={reload}>Reload card</button>}
 {ready&&<><form onSubmit={e=>{e.preventDefault();mutate(card?'save':'create')}} style={{display:'grid',gap:12}}>
 {['name','title','organization','phone','email','website'].map(k=><label key={k} style={{display:'grid',gap:4}}>{k[0].toUpperCase()+k.slice(1)}<input style={style} value={fields[k]} required={k==='name'} disabled={busy} type={k==='email'?'email':k==='phone'?'tel':k==='website'?'url':'text'} maxLength={k==='website'?2048:k==='email'?254:k==='phone'?30:120} onChange={e=>change(k,e.target.value)}/></label>)}
 {['Phone','Email','Website'].map(k=><label key={k}><input type="checkbox" disabled={busy} checked={fields['show'+k]} onChange={e=>change('show'+k,e.target.checked)}/> Display {k.toLowerCase()} publicly</label>)}
 <button disabled={busy} style={primary} type="submit">{card?'Save draft':'Create card'}</button>
 </form>
 {card&&<section style={{display:'grid',gap:12,borderTop:'1px solid #cbd5e1',paddingTop:16}}><p><strong>{card.published?'Published':'Unpublished'}</strong> · revision {card.revision}</p><button type="button" disabled={busy||dirty} style={primary} onClick={()=>mutate('publish')}>Publish saved draft</button>{href&&<>
 <a style={{...primary,textDecoration:'none',textAlign:'center'}} href={href}>Open published card</a>
 <a href={href+'/contact.vcf'}>Save contact</a>
 <label style={{display:'grid',gap:4}}>QR destination
  <select style={style} value={qrDestination} onChange={event=>setQrDestination(event.target.value)}>
   <option value="card">Published card</option>
   <option value="contact">Save contact</option>
  </select>
 </label>
 <a href={href+'/qr.png'+qrQuery}>Open QR code</a>
 <a href={href+'/qr.png'+qrQuery} download="ea-connect-qr.png">Download PNG QR code</a>
 <a href={href+'/qr.svg'+qrQuery} download="ea-connect-qr.svg">Download SVG QR code</a>
 <button type="button" style={style} disabled={busy} onClick={async()=>{try{await navigator.clipboard.writeText(new URL(href,location.origin).href);setStatus('Card link copied.')}catch{setStatus('Open the card to copy its link.')}}}>Copy card link</button>
 <button type="button" disabled={busy} style={style} onClick={()=>{if(dirty){setStatus('Save or reload the unsaved draft before unpublishing.');return}mutate('unpublish')}}>Unpublish card</button>
 </>}</section>}
 </>}
 <p>Lead capture, automated outreach and paid upgrades are disabled pending independent verification and admission.</p>
 </main>;
}
