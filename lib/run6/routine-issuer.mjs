import {createHash,createPublicKey} from 'node:crypto';

const digest=key=>createHash('sha256').update(key.export({type:'spki',format:'der'})).digest('hex');
// Public fingerprint from EA #653. Website review custody cannot authorize payments.
const reviewOnly='1a8c0365b70aae6bc06b9896e4da3dfe6419f027e1320efb1dc6e507218fb54c';
export function routineIssuer(env){
  const deny=()=>{throw new Error('ROUTINE_ISSUER_UNAVAILABLE');};
  const pem=env.EA_SANDBOX_ISSUER_PUBLIC_KEY;
  if(typeof pem!=='string'||!pem.startsWith('-----BEGIN PUBLIC KEY-----'))deny();
  const key=createPublicKey(pem);
  const pin=digest(key);
  if(key.asymmetricKeyType!=='ed25519'||pin===reviewOnly||pin!==env.EA_SANDBOX_ISSUER_SHA256)deny();
  for(const value of [env.EA_RUN6_APPROVAL_PUBLIC_KEY,env.EA_STACK_REVIEW_PUBLIC_KEY]){
    if(!value)continue;
    const raw=value.trim().replaceAll('\\n','\n');
    const other=createPublicKey(raw.startsWith('-----')?raw:{key:Buffer.from(raw,'base64'),type:'spki',format:'der'});
    if(pin===digest(other))deny();
  }
  return key;
}
