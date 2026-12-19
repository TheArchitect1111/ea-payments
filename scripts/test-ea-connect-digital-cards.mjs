import * as api from '../src/bricks/ea-connect-digital-cards/core.mjs';
async function runTests(api){
const {createCard,editCard,publicCard,makeVcard,eligibleForFollowup,cleanFields,saveCard}=api;
const a={tenantId:"synthetic-a",ownerId:"member-a",role:"staff",active:true,admitted:true},id="12345678-1234-4123-8123-123456789abc",x={name:"Alex, Example",title:"Founder; Coach",organization:"EA",phone:"+15550123456",email:"alex@example.invalid",website:"https://example.invalid",showPhone:false,showEmail:true,showWebsite:true};let n=0;
const ok=(v,label)=>{if(!v)throw Error(label);n++};const rejects=(fn,label)=>{let caught=false;try{fn()}catch{caught=true}ok(caught,label)};
const row=createCard(a,id,x);ok(publicCard(row)===null,"draft private");const p=editCard(a,row,1,"publish"),pub=publicCard(p);
ok(pub.phone===""&&pub.email===x.email&&!Object.hasOwn(pub,"tenantId")&&!Object.hasOwn(pub,"ownerId"),"public allowlist");
ok(makeVcard(pub).includes("FN:Alex\\, Example")&&makeVcard(pub).includes("TITLE:Founder\\; Coach")&&!makeVcard(pub).includes(x.phone),"vCard privacy/escaping");
const edited=editCard(a,p,2,"save",{...x,name:"New Name"});ok(publicCard(edited).name===x.name,"draft not public");ok(publicCard(editCard(a,edited,3,"unpublish"))===null,"unpublish");
rejects(()=>editCard({...a,tenantId:"b"},row,1,"publish"),"cross tenant");rejects(()=>editCard({...a,ownerId:"b"},row,1,"publish"),"cross owner");rejects(()=>createCard({...a,role:"guest"},id,x),"guest");rejects(()=>createCard({...a,active:false},id,x),"inactive");rejects(()=>createCard({...a,admitted:false},id,x),"unadmitted");rejects(()=>editCard(a,row,0,"publish"),"stale");rejects(()=>cleanFields({...x,name:"Name\r\nTEL:evil"}),"injection");rejects(()=>cleanFields({...x,website:"javascript:alert(1)"}),"unsafe URL");rejects(()=>cleanFields({...x,showEmail:"true"}),"visibility flag");rejects(()=>cleanFields({...x,tenantId:"forged"}),"unexpected key");
const e={verified:true,active:true,tenantId:a.tenantId,feature:"connect-card-followup"},c={tenantId:a.tenantId,cardId:id,purpose:"marketing-followup",channel:"email",granted:true,revokedAt:null,textVersion:"v1",grantedAt:"2026-11-30T00:00:00Z"};
ok(eligibleForFollowup(e,c,"email",a.tenantId,id),"eligible");ok(!eligibleForFollowup(e,{...c,revokedAt:"2026-11-30"},"email",a.tenantId,id),"revoked");ok(!eligibleForFollowup(e,c,"sms",a.tenantId,id),"channel");ok(!eligibleForFollowup({...e,verified:false},c,"email",a.tenantId,id),"unverified payment");ok(!eligibleForFollowup(e,c,"email","b",id),"tenant scope");
let saved=null;const store={transactional:true,readOwned:async()=>saved,compareAndSwap:async(t,o,k,rev,v)=>{if((saved?.revision??0)!==rev)return false;saved=v;return true}};
ok((await saveCard(store,a,id,0,"create",x)).revision===1,"synthetic create");ok((await saveCard(store,a,id,1,"publish")).revision===2,"synthetic publish");let caught=false;try{await saveCard(null,a,id,0,"create",x)}catch{caught=true}ok(caught,"missing storage denies");
return n}
console.log('PASS: '+await runTests(api)+' card contract assertions');
