import type {BrandProfile} from '@/lib/creative-studio/types';
// Browser-only projection of the existing Creative Studio profile; no tenant ID,
// authenticated record, remote URL, or persistence is accepted by this demo.
export type PreviewBrand=Pick<BrandProfile,'organizationName'|'primaryColor'|'secondaryColor'|'typography'|'voice'|'missionStatement'|'preferredCta'> & {logoPng:string;photoPng:string};
export const emptyBrand:PreviewBrand={organizationName:'',primaryColor:'#24486a',secondaryColor:'#d8b66c',typography:'Arial, sans-serif',voice:'',missionStatement:'',preferredCta:'',logoPng:'',photoPng:''};
export const fonts=['Arial, sans-serif','Georgia, serif','system-ui, sans-serif'] as const;
export function contrastInk(hex:string){const c=/^#[0-9a-f]{6}$/i.test(hex)?hex:'#24486a';const a=[1,3,5].map(i=>{const x=parseInt(c.slice(i,i+2),16)/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});return .2126*a[0]+.7152*a[1]+.0722*a[2]>.179?'#000000':'#ffffff';}
export function brandName(b:PreviewBrand,fallback:string){return b.organizationName.trim()||fallback;}
