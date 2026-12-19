import {notFound} from 'next/navigation';
import {readPublished,cardFeatureEnabled} from '@/src/bricks/ea-connect-digital-cards/runtime.mjs';
import {publicCard} from '@/src/bricks/ea-connect-digital-cards/core.mjs';
export const dynamic='force-dynamic';
export const revalidate=0;
export const runtime='nodejs';
export const metadata={title:'EA Connect | Digital Card',robots:{index:false,follow:false}};
export default async function DigitalCard({params}){
 const {cardId}=await params;
 if(!cardFeatureEnabled())notFound();
 const raw=await readPublished(cardId).catch(()=>null);
 const card=publicCard(raw);
 if(!card)notFound();
 const base='/connect/card/'+card.id;
 const button={display:'block',padding:'14px',borderRadius:12,background:'#163c32',color:'white',textDecoration:'none',textAlign:'center'};
 return <main style={{background:'#f4f7f5',minHeight:'100vh',padding:'24px 16px',fontFamily:'system-ui'}}><article style={{margin:'auto',maxWidth:440,background:'white',borderRadius:24,padding:24,boxShadow:'0 10px 40px #163c3218',overflowWrap:'anywhere'}}>
 <p style={{color:'#163c32',fontSize:13,fontWeight:700,letterSpacing:2}}>EA CONNECT</p><div aria-hidden="true" style={{width:76,height:76,borderRadius:'50%',background:'#163c32',color:'white',display:'grid',placeItems:'center',fontSize:30}}>{card.name.slice(0,1)}</div><h1>{card.name}</h1><p>{card.title}</p><p>{card.organization}</p><div style={{display:'grid',gap:12,marginTop:24}}>
 {card.phone&&<><a style={button} href={'tel:'+card.phone.replace(/[^+0-9]/g,'')}>Call</a><a style={button} href={'sms:'+card.phone.replace(/[^+0-9]/g,'')}>Text</a></>}
 {card.email&&<a style={button} href={'mailto:'+encodeURIComponent(card.email)}>Email</a>}{card.website&&<a style={button} href={card.website} rel="noopener noreferrer">Website</a>}
 <a style={button} href={base+'/contact.vcf'}>Save contact</a><a style={button} href={base+'/qr.png'}>View QR code</a></div>
 <p style={{fontSize:12,color:'#475569',marginTop:24}}>Digital card by Efficiency Architects · Preview fixture</p>
 </article></main>;
}
