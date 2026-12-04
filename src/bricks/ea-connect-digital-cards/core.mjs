// EA Connect domain; only server-verified actor and entitlement inputs are trusted. No live store installed.
function textField(v,max,required=false){if(typeof v!=="string"||/[\u0000-\u001f\u007f]/u.test(v))throw Error("Invalid text");const s=v.trim();if(s.length>max||(required&&!s))throw Error("Invalid text length");return s}

function cardId(v){if(typeof v!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v))throw Error("Invalid card ID");return v.toLowerCase()}

function cleanFields(x){if(!x||typeof x!=="object"||Array.isArray(x))throw Error("Invalid card fields");const allowed=["name","title","organization","phone","email","website","showPhone","showEmail","showWebsite"];if(Object.keys(x).some(k=>!allowed.includes(k)))throw Error("Unexpected card field");const name=textField(x.name,120,true),title=textField(x.title??"",120),organization=textField(x.organization??"",120),phone=textField(x.phone??"",30),email=textField(x.email??"",254),website=textField(x.website??"",2048);if(phone&&!/^\+?[0-9 ()-]{3,30}$/.test(phone))throw Error("Invalid phone");if(email&&!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email))throw Error("Invalid email");if(website&&!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?::[0-9]{1,5})?(?:[/?#][^\s\\]*)?$/i.test(website))throw Error("HTTPS website required");if(website&&typeof URL==="function"){const url=new URL(website);if(url.protocol!=="https:"||url.username||url.password)throw Error("HTTPS website required")};for(const key of ["showPhone","showEmail","showWebsite"])if(typeof x[key]!=="boolean")throw Error("Explicit visibility required");return {name,title,organization,phone,email,website,showPhone:x.showPhone,showEmail:x.showEmail,showWebsite:x.showWebsite}}

function checkActor(a){if(!a||a.admitted!==true||a.active!==true||!["staff","manager","admin","owner"].includes(a.role)||typeof a.tenantId!=="string"||!a.tenantId||typeof a.ownerId!=="string"||!a.ownerId)throw Error("Card access denied")}

function createCard(a,id,input){checkActor(a);return {id:cardId(id),tenantId:a.tenantId,ownerId:a.ownerId,revision:1,draft:cleanFields(input),published:null}}

function editCard(a,row,rev,action,input){checkActor(a);if(!row||row.tenantId!==a.tenantId||row.ownerId!==a.ownerId)throw Error("Card access denied");if(!Number.isSafeInteger(rev)||row.revision!==rev)throw Error("Revision conflict");if(action==="save")return {...row,revision:row.revision+1,draft:cleanFields(input)};if(action==="publish")return {...row,revision:row.revision+1,published:cleanFields(row.draft)};if(action==="unpublish")return {...row,revision:row.revision+1,published:null};throw Error("Invalid card action")}

function publicCard(row){if(!row?.published)return null;const p=cleanFields(row.published);return {id:cardId(row.id),name:p.name,title:p.title,organization:p.organization,phone:p.showPhone?p.phone:"",email:p.showEmail?p.email:"",website:p.showWebsite?p.website:""}}

function vcardEscape(s){return s.replace(/\\/g,"\\\\").replace(/;/g,"\\;").replace(/,/g,"\\,").replace(/\r\n|\r|\n/g,"\\n")}

function foldVcard(line){let out="",current="",len=0;for(const c of line){const cp=c.codePointAt(0),n=cp<=127?1:cp<=2047?2:cp<=65535?3:4;if(len+n>75){out+=current+"\r\n";current=" ";len=1}current+=c;len+=n}return out+current}

function makeVcard(card){if(!card)throw Error("Card not published");const lines=["BEGIN:VCARD","VERSION:3.0","FN:"+vcardEscape(card.name),"N:"+vcardEscape(card.name)+";;;;"];for(const [key,value] of [["TITLE",card.title],["ORG",card.organization],["TEL;TYPE=WORK,VOICE",card.phone],["EMAIL;TYPE=INTERNET",card.email],["URL",card.website]])if(value)lines.push(key+":"+vcardEscape(value));return [...lines,"END:VCARD"].map(foldVcard).join("\r\n")+"\r\n"}

function eligibleForFollowup(e,c,channel,tenant,id){return e?.verified===true&&e?.active===true&&e?.tenantId===tenant&&e?.feature==="connect-card-followup"&&c?.tenantId===tenant&&c?.cardId===id&&c?.purpose==="marketing-followup"&&c?.channel===channel&&["email","sms"].includes(channel)&&c?.granted===true&&c?.revokedAt===null&&typeof c?.textVersion==="string"&&!!c.textVersion&&typeof c?.grantedAt==="string"&&Number.isFinite(Date.parse(c.grantedAt))}

async function saveCard(store,a,id,rev,action,input){checkActor(a);if(!store||store.transactional!==true||typeof store.readOwned!=="function"||typeof store.compareAndSwap!=="function")throw Error("Transactional store required");const key=cardId(id),old=await store.readOwned(a.tenantId,a.ownerId,key);const next=action==="create"&&rev===0&&!old?createCard(a,key,input):editCard(a,old,rev,action,input);if(!await store.compareAndSwap(a.tenantId,a.ownerId,key,rev,next))throw Error("Revision conflict");const actual=await store.readOwned(a.tenantId,a.ownerId,key);if(JSON.stringify(actual)!==JSON.stringify(next))throw Error("Durable read-back mismatch");return actual}
export {cleanFields,createCard,editCard,publicCard,makeVcard,eligibleForFollowup,saveCard};
