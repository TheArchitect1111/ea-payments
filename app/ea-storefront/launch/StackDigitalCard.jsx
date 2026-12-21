'use client';
// Read-only storefront composition of the EA Connect card contract and its
// public card presentation (Stack PR #664). No runtime/storage/publish adapter.
import {useState} from 'react';
import {createCard,editCard,publicCard,makeVcard} from '@/src/bricks/ea-connect-digital-cards/core.mjs';
import {usePreviewBrand} from './BrandPreview';
import {contrastInk} from '@/lib/ea-storefront/preview-brand';
import {sampleDestination} from '@/lib/ea-storefront/customer-journey';
import {cardSampleHref,websiteSampleHref} from '@/lib/ea-storefront/experience-samples';
import ExperienceIcon from './ExperienceIcon';
import BrandedQr from './BrandedQr';
const actor={tenantId:'synthetic-storefront-preview',ownerId:'synthetic-preview-editor',role:'staff',active:true,admitted:true};
const id='12345678-1234-4123-8123-123456789abc';
const profiles={
 'digital-card-1':{name:'Jordan Lee',title:'Business Consultant',organization:'Jordan Advisory',phone:'+1 202 555 0101',email:'jordan@example.invalid',website:'https://example.invalid',site:'consultant'},
 'digital-card-2':{name:'Taylor Brooks',title:'Coach & Trainer',organization:'Next Chapter Learning',phone:'+1 202 555 0102',email:'taylor@example.invalid',website:'https://example.invalid',site:'trainer'},
 'digital-card-3':{name:'Alex Morgan',title:'Independent Maker',organization:'Willow Studio',phone:'+1 202 555 0103',email:'alex@example.invalid',website:'https://example.invalid',site:'shop'}
};
export function CardThumbnail({sample}){const p=profiles[sample.id];if(!p)return null;return <div className="ea-card-thumbnail" style={{background:sample.accent,color:contrastInk(sample.accent)}}><span className="ea-card-thumb-avatar">{p.name.split(' ').map(s=>s[0]).join('')}</span><strong>{p.name}</strong><small>{p.title}</small><div className="ea-card-thumb-icons"><ExperienceIcon name="contact"/><ExperienceIcon name="mail"/><ExperienceIcon name="globe"/></div></div>;}
export default function StackDigitalCard({sample,qrPng,sampleCodes={},sampleUrls={},standalone=false}){
 const {brand}=usePreviewBrand(),[feedback,setFeedback]=useState(''),[showQr,setShowQr]=useState(false);
 const p=profiles[sample.id];if(!p)return null;
 const primary=brand.primaryColor!=='#24486a'||brand.organizationName||brand.logoPng?brand.primaryColor:sample.accent;
 const accent=brand.secondaryColor,displayName=brand.organizationName.trim()||p.name;
 let card;try{card=publicCard(editCard(actor,createCard(actor,id,{name:displayName,title:p.title,organization:brand.organizationName.trim()||p.organization,phone:p.phone,email:p.email,website:p.website,showPhone:true,showEmail:true,showWebsite:true}),1,'publish'));}catch{return <p role="alert">Enter a valid name to preview your card.</p>;}
 if(!card)return null;
 const save=()=>{const url=URL.createObjectURL(new Blob([makeVcard(card)],{type:'text/vcard;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='ea-sample-contact.vcf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setFeedback('Sample contact prepared for download.');};
 const demoAction=(label)=>setFeedback(label+' would open the corresponding app in a published card. No real communication is sent from this sample.');
 const url=sampleUrls[sample.id],plain=sampleCodes[sample.id]||qrPng;
 return <div className="ea-card-experience" data-stack-component="ea-connect-digital-cards">
  <div className="ea-card-phone rounded-[24px] border-[7px] border-[#172033] bg-white shadow-xl" aria-label="Interactive digital business card on a phone">
   <div className="ea-card-device-top" aria-hidden="true"><span/></div>
   <div className="ea-card-cover" style={{background:primary,color:contrastInk(primary),fontFamily:brand.typography||'system-ui'}}>
    <div className="ea-card-identity">{brand.photoPng?<img src={brand.photoPng} width={76} height={76} alt="Your selected photo"/>:brand.logoPng?<img src={brand.logoPng} width={76} height={76} alt="Your selected logo"/>:<span className="ea-card-avatar" aria-hidden="true">{card.name.split(/\s+/).slice(0,2).map(s=>s[0]).join('')}</span>}
    {brand.photoPng&&brand.logoPng&&<img className="ea-card-secondary-logo" src={brand.logoPng} alt="Your selected logo" width={38} height={38}/>}
    <h4>{card.name}</h4><p>{card.title}</p><p>{card.organization}</p>{brand.missionStatement&&<p>{brand.missionStatement}</p>}</div>
   </div>
   <div className="ea-card-phone-body">
    <button className="ea-card-save" type="button" style={{background:primary,color:contrastInk(primary)}} onClick={save}><ExperienceIcon name="contact"/> Save contact</button>
    <div className="ea-card-contact-actions">
     <button type="button" onClick={()=>demoAction('Call')}>Call</button><button type="button" onClick={()=>demoAction('Text')}>Text</button><button type="button" onClick={()=>demoAction('Email')}><ExperienceIcon name="mail"/>Email</button><a href={websiteSampleHref(p.site)} target="_blank" rel="noopener"><ExperienceIcon name="globe"/>Website</a>
    </div>
    <button type="button" className="ea-card-qr-toggle" aria-expanded={showQr} onClick={()=>setShowQr(v=>!v)}>{showQr?'Hide QR code':'Show QR code'}</button>
    {showQr&&<><BrandedQr destination={url||sampleDestination} plain={plain} name={card.name} accent={primary}/><small>{url?'Scan to open this sample card. Protected Preview access may be required.':'Sample QR opens EA’s homepage.'}</small></>}
    <p role="status" className="ea-card-feedback">{feedback}</p>
    <p className="ea-muted">Fictional contact · No messages are sent.</p>
   </div>
  </div>
  {!standalone&&<div className="ea-card-benefits"><p className="ea-eyebrow">EA Connect · Digital business card</p><h3>One card. Every important connection.</h3><p>Let people call, text, email, visit your website or save your contact from one mobile-friendly card.</p><ul><li>Share a link or a branded QR code.</li><li>Keep your name and identity front and center.</li><li>Choose which contact details people can see.</li></ul><a className="ea-text-link" href={cardSampleHref(sample.id)} target="_blank" rel="noopener">Open this sample card on your device</a><p className="ea-muted">Try the buttons. Calls and messages are simulated; the sample contact download is real. Card ordering and publishing are not yet available.</p></div>}
 </div>;
}
