import {notFound} from 'next/navigation';
import Link from 'next/link';
import {getStorefrontProduct} from '@/lib/ea-storefront/catalog';
import SandboxCheckout from '../../SandboxCheckout';
export const dynamic='force-dynamic';
export const metadata={robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{slug:string}>}){
 const e=process.env;
 if(e.VERCEL_ENV!=='preview'||e.VERCEL_GIT_COMMIT_REF!=='ea/dual-launch-integration-20261215'||!e.VERCEL_URL||!e.VERCEL_GIT_COMMIT_SHA||!e.VERCEL_DEPLOYMENT_ID)notFound();
 const {slug}=await params,p=getStorefrontProduct(slug);
 if(!p||['qr','digital-card'].includes(slug))notFound();
 const release={origin:'https://'+e.VERCEL_URL,commit:e.VERCEL_GIT_COMMIT_SHA,branch:e.VERCEL_GIT_COMMIT_REF,deployment:e.VERCEL_DEPLOYMENT_ID};
 return <main style={{maxWidth:760,margin:'auto',padding:24}}><Link href={'/ea-storefront/product/'+slug}>Return to offering</Link><h1>{p.title}: authorized sandbox purchase</h1><p>Approved synthetic operators only. Test cards, no real charges or publication.</p><SandboxCheckout offering={slug} release={release}/></main>;
}
