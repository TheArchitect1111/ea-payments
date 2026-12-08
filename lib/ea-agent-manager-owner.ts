import {createHmac,timingSafeEqual} from 'node:crypto';
// Accept the existing EA signed-cookie format only with an explicit owner and MFA claim.
export function explicitOwner(token:string|undefined,secret:string|undefined,now=Date.now()):boolean{
 if(!token||!secret||token.length>8192)return false;
 const [payload,signature,extra]=token.split('.');
 if(extra!==undefined||!payload||!signature||!/^[a-f0-9]{64}$/i.test(signature))return false;
 try{
  const expected=createHmac('sha256',secret).update(payload).digest();
  const supplied=Buffer.from(signature,'hex');
  if(supplied.length!==expected.length||!timingSafeEqual(expected,supplied))return false;
  const data=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
  return typeof data.email==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)&&data.role==='owner'&&data.mfa===true&&typeof data.exp==='number'&&Number.isFinite(data.exp)&&data.exp>now;
 }catch{return false;}
}
