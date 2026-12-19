'use client';
import {useState} from 'react';
import {createCard,editCard,publicCard,makeVcard} from '@/src/bricks/ea-connect-digital-cards/core.mjs';
const actor={tenantId:'synthetic-preview',ownerId:'synthetic-editor',role:'staff',active:true,admitted:true};
const id='12345678-1234-4123-8123-123456789abc';
const initial={name:'Alex Example',title:'Business Owner',organization:'Example Company',phone:'',email:'',website:'',showPhone:false,showEmail:false,showWebsite:false};
export default function CardPreview(){
 const [fields,setFields]=useState(initial),[card,setCard]=useState(null),[error,setError]=useState(''),[qr,setQr]=useState('');
 function preview(e){e.preventDefault();try{setCard(publicCard(editCard(actor,createCard(actor,id,fields),1,'publish')));setError('')}catch{setCard(null);setError('Check your name, contact details and HTTPS website.');}}
 function exportContact(){if(!card)return;const url=URL.createObjectURL(new Blob([makeVcard(card)],{type:'text/vcard;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='preview-contact.vcf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function sampleQr(){try{const {default:QRCode}=await import('qrcode');setQr(await QRCode.toDataURL('https://example.invalid/connect/card/'+id,{width:360,margin:4,errorCorrectionLevel:'M'}));setError('')}catch{setError('Sample QR unavailable.');}}
 return <div style={{display:'grid',gap:20,maxWidth:650,margin:'auto',padding:20,fontFamily:'system-ui,sans-serif'}}>
 <div><h1>EA Connect | Digital cards</h1><p role="status">Synthetic design preview only. Nothing is saved, published, sent or billed. Use fictional details.</p></div>
 <form onSubmit={preview} style={{display:'grid',gap:12}}>
 {['name','title','organization','phone','email','website'].map(key=><label key={key} style={{display:'grid',gap:4}}><span>{key[0].toUpperCase()+key.slice(1)}</span><input required={key==='name'} type={key==='email'?'email':key==='website'?'url':key==='phone'?'tel':'text'} value={fields[key]} onChange={e=>{setFields({...fields,[key]:e.target.value});setCard(null)}} style={{padding:12,border:'1px solid #64748b',borderRadius:8,fontSize:16}}/></label>)}
 {['Phone','Email','Website'].map(key=><label key={key}><input type="checkbox" checked={fields['show'+key]} onChange={e=>{setFields({...fields,['show'+key]:e.target.checked});setCard(null)}}/> Display {key.toLowerCase()} on card</label>)}
 <button type="submit" style={{padding:14,background:'#163C32',color:'white',borderRadius:8,border:0}}>Preview card</button></form>
 {error&&<p role="alert">{error}</p>}
 {card&&<article aria-label="Card preview" style={{background:'#163C32',color:'white',padding:24,borderRadius:18,textAlign:'center',overflowWrap:'anywhere'}}><p>EA CONNECT</p><h2>{card.name}</h2><p>{card.title}</p><p>{card.organization}</p>{card.phone&&<p>{card.phone}</p>}{card.email&&<p>{card.email}</p>}{card.website&&<p>{card.website}</p>}<button onClick={exportContact} style={{padding:12}}>Export sample contact</button></article>}
 <button onClick={sampleQr} style={{padding:12}}>Generate sample QR</button>{qr&&<figure style={{margin:0,textAlign:'center'}}><img src={qr} width={240} height={240} style={{maxWidth:'100%',height:'auto'}} alt="Sample QR code for an intentionally non-live example URL"/><figcaption>Sample QR only. Destination is not a published card.</figcaption></figure>}
 <p>Publishing, customer registration, lead capture and premium features remain disabled until the storage and release gates pass.</p>
 </div>;
}
