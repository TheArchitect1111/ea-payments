import {bricksInquiryPreview} from './inquiry-scope';
// Website-only release. Production is disabled unless BOTH existing owner-controlled
// flags are explicitly true on the canonical EA host. Preview is branch-exact.
export function marketingScope(env:Record<string,string|undefined>,host:string|null){
 if(bricksInquiryPreview(env))return true;
 return env.VERCEL_ENV==='production'&&env.VERCEL_TARGET_ENV!=='preview'&&
 env.EA_PUBLIC_STOREFRONT_ENABLED==='true'&&env.EA_PUBLIC_BRICKS_INQUIRY_ENABLED==='true'&&
 host?.toLowerCase()==='efficiencyarchitects.online';
}
export async function marketingEnabled(){
 const {headers}=await import('next/headers');
 return marketingScope(process.env,(await headers()).get('host'));
}
