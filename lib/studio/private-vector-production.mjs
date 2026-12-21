// EA Design Studio private vector production worker.
// Original vector compositions; no network, provider, storage, or publication.
import {createHash} from 'node:crypto';
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&apos;");
const validColor=s=>typeof s==='string'&&/^#[a-f0-9]{6}$/i.test(s);
const requireText=(s,n)=>{if(typeof s!=='string'||!s.trim()||s.length>n||/[\x00-\x1f]/.test(s))throw Error('Invalid or overlong approved display copy');return escape(s.trim())};
const palettes={
 editorial:{paper:'#f7f1e4',ink:'#254638',accent:'#b47640',secondary:'#e8d5b7',font:'Georgia,serif'},
 tactile:{paper:'#f5e5d8',ink:'#6a332a',accent:'#bd704b',secondary:'#eac8af',font:'Georgia,serif'},
 modern:{paper:'#eef2f6',ink:'#152e50',accent:'#28629a',secondary:'#b8d4ea',font:'Arial,sans-serif'}
};
const text=(x,y,size,fill,s,opts='')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+fill+'" '+opts+'>'+s+'</text>';
const rect=(x,y,w,h,fill,rx=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+fill+'"/>';
const line=(x,y,x2,y2,stroke,width=2)=>'<path d="M'+x+' '+y+'L'+x2+' '+y2+'" stroke="'+stroke+'" stroke-width="'+width+'"/>';
const svg=(w,h,body)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+body+'</svg>';
function mark(style,x,y,r,ink,paper){
 if(style==='editorial')return '<g transform="translate('+x+' '+y+')"><circle r="'+r+'" fill="'+ink+'"/><path d="M-'+r*.48+' 0 Q0 -'+r*.85+' '+r*.48+' 0 Q0 '+r*.85+' -'+r*.48+' 0Z" stroke="'+paper+'" stroke-width="4" fill="none"/><path d="M0 -'+r*.48+'V'+r*.48+'" stroke="'+paper+'" stroke-width="3"/></g>';
 if(style==='tactile')return '<g transform="translate('+x+' '+y+')"><rect x="-'+r+'" y="-'+r+'" width="'+2*r+'" height="'+2*r+'" rx="'+r*.22+'" fill="'+ink+'"/><path d="M-'+r*.55+' '+r*.35+'L0 -'+r*.52+'L'+r*.55+' '+r*.35+'M-'+r*.36+' 0H'+r*.36+'" fill="none" stroke="'+paper+'" stroke-width="5" stroke-linecap="round"/></g>';
 return '<g transform="translate('+x+' '+y+')"><rect x="-'+r+'" y="-'+r+'" width="'+2*r+'" height="'+2*r+'" rx="'+r*.23+'" fill="'+ink+'"/><path d="M-'+r*.55+' '+r*.45+'V-'+r*.45+'H'+r*.55+'M-'+r*.55+' 0H'+r*.2+'" stroke="'+paper+'" stroke-width="5" fill="none" stroke-linecap="square"/></g>';
}
function lines(s,max){const out=[];for(const word of s.split(/\s+/)){if(word.length>max)throw Error('Word exceeds type measure');if(!out.length||out.at(-1).length+word.length+1>max)out.push(word);else out[out.length-1]+=' '+word}return out;}
function block(s,x,y,max,size,fill,font,limit=4){const rows=lines(s,max);if(rows.length>limit)throw Error('Copy exceeds layout measure');return rows.map((row,i)=>text(x,y+i*size*1.2,size,fill,row,'font-family="'+font+'"')).join('')}
export function renderStudioVector(brief){
 if(!brief||!['brand-identity','business-launch-kit','marketing-design'].includes(brief.offering))throw Error('Specialist renderer not available');
 if(!brief.synthetic||brief.publicationAuthorized!==false)throw Error('Private synthetic pilot only');
 const style=brief.style,p=palettes[style];if(!p)throw Error('Approved composition required');
 const name=requireText(brief.name,28),tag=requireText(brief.tagline,70),headline=requireText(brief.headline,44),cta=requireText(brief.cta,24),contact=requireText(brief.contact,48);
 const ink=brief.primary??p.ink;if(!validColor(ink))throw Error('Invalid primary');
 const {paper,accent,secondary,font}=p;
 const wordmark=(x,y,r)=>mark(style,x,y,r,ink,paper)+text(x+r+22,y+9,29,ink,name,'font-family="'+font+'" font-weight="700"');
 const pattern=(x,y,w,h)=>style==='editorial'?Array.from({length:7},(_,i)=>'<ellipse cx="'+(x+w*.5)+'" cy="'+(y+h*.5)+'" rx="'+(18+i*8)+'" ry="'+(h*.34)+'" transform="rotate('+(i*23)+' '+(x+w*.5)+' '+(y+h*.5)+')" fill="none" stroke="'+accent+'" stroke-width="1.6"/>').join(''):style==='tactile'?Array.from({length:4},(_,i)=>'<path d="M'+(x+i*w/4)+' '+(y+h)+' Q'+(x+i*w/4+w/8)+' '+y+' '+(x+(i+1)*w/4)+' '+(y+h)+'Z" fill="'+(i%2?accent:secondary)+'"/>').join(''):Array.from({length:5},(_,i)=>rect(x+i*w/5,y+h*(.12*i),w/6,h*(1-.12*i),i%2?accent:ink,4)).join('');
 const files={};
 files['wordmark.svg']=svg(1000,260,rect(0,0,1000,260,paper)+mark(style,120,130,60,ink,paper)+block(name,220,145,24,54,ink,font,2));
 files['brand-system.svg']=svg(1200,900,rect(0,0,1200,900,paper)+text(48,54,19,ink,'VISUAL IDENTITY  /  '+style.toUpperCase(),'font-family="Arial" letter-spacing="3"')+line(48,78,1152,78,ink)+wordmark(110,192,53)+block(tag,48,295,44,29,ink,font,2)+rect(690,104,462,300,secondary,16)+pattern(720,135,400,245)+text(48,440,20,ink,'01  /  COLOUR SYSTEM','font-family="Arial" letter-spacing="2"')+[ink,accent,secondary,paper].map((c,i)=>rect(48+i*280,465,264,112,c,10)+text(56+i*280,603,18,ink,c.toUpperCase(),'font-family="Arial"')).join('')+line(48,635,1152,635,ink)+text(48,676,20,ink,'02  /  TYPOGRAPHY','font-family="Arial" letter-spacing="2"')+text(48,795,94,ink,'Aa','font-family="'+font+'"')+text(260,738,30,ink,name,'font-family="'+font+'" font-weight="700"')+block(tag,260,785,43,24,ink,'Arial',2));
 files['business-card.svg']=svg(1050,600,rect(0,0,1050,600,ink)+mark(style,130,130,56,paper,ink)+block(name,70,275,25,54,paper,font,2)+block(tag,70,370,46,25,paper,'Arial',2)+line(70,440,980,440,paper)+text(70,505,24,paper,contact,'font-family="Arial"'));
 function promo(w,h){
  if(style==='editorial')return svg(w,h,rect(0,0,w,h,paper)+rect(w*.58,0,w*.42,h,secondary)+pattern(w*.62,h*.13,w*.34,h*.65)+wordmark(65,75,28)+block(headline,42,h*.32,18,Math.min(63,w*.063),ink,font,3)+block(tag,42,h*.66,30,27,ink,'Arial',3)+rect(42,h*.84,w*.46,66,ink,6)+text(60,h*.84+42,25,paper,cta,'font-family="Arial" font-weight="700"'));
  if(style==='tactile')return svg(w,h,rect(0,0,w,h,paper)+rect(0,0,w,h*.40,ink)+pattern(w*.10,h*.035,w*.8,h*.35)+mark(style,60,h*.48,27,ink,paper)+text(105,h*.49,29,ink,name,'font-family="'+font+'"')+block(headline,42,h*.59,25,Math.min(58,w*.06),ink,font,2)+block(tag,42,h*.75,42,26,ink,'Arial',2)+rect(42,h*.87,w-84,66,ink,8)+text(62,h*.87+42,25,paper,cta,'font-family="Arial"'));
  return svg(w,h,rect(0,0,w,h,ink)+rect(w*.75,0,w*.25,h,accent)+pattern(w*.77,h*.10,w*.20,h*.65)+mark(style,66,72,30,paper,ink)+text(112,83,28,paper,name,'font-family="Arial" font-weight="700"')+block(headline,42,h*.29,19,Math.min(65,w*.067),paper,'Arial',3)+line(42,h*.54,w*.70,h*.54,paper)+block(tag,42,h*.63,32,27,paper,'Arial',3)+rect(42,h*.85,w*.61,67,paper,4)+text(62,h*.85+42,25,ink,cta,'font-family="Arial" font-weight="700"'));
 }
 if(brief.offering!=='brand-identity'){files['social-square.svg']=promo(1080,1080);files['social-story.svg']=promo(1080,1920);}
 if(brief.offering==='business-launch-kit')files['launch-sheet.svg']=svg(1200,900,rect(0,0,1200,900,paper)+wordmark(105,105,43)+line(50,180,1150,180,ink)+text(50,240,25,ink,'YOUR BUSINESS LAUNCH','font-family="Arial" letter-spacing="3"')+block(headline,50,340,24,64,ink,font,3)+rect(720,230,430,405,secondary,18)+pattern(750,280,370,300)+block(tag,50,620,38,30,ink,'Arial',3)+rect(50,750,1100,96,ink,10)+text(80,809,31,paper,cta,'font-family="Arial" font-weight="700"'));
 if(brief.offering==='marketing-design'){delete files['brand-system.svg'];delete files['business-card.svg'];}
 return {files,manifest:{offering:brief.offering,style,renderedBy:'ea-vector-web',briefHash:createHash('sha256').update(JSON.stringify(brief)).digest('hex'),approvalRequired:true,published:false,fulfillmentComplete:false,qualityStatus:'REVIEW_REQUIRED'}};
}
