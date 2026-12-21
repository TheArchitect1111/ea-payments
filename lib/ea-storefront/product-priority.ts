// Owner-directed merchandising order. A demand-informed hypothesis, not measured EA sales.
export const productPriority=["websites","portals","customer-acquisition","automation","brand-identity","business-launch-kit","marketing-design","digital-card","qr","presentations","career-kit","headshots","portfolio","media-kit","invitations","celebration-kit","memory-book","planners","resources","greeting-cards","vision-board","digital-art"] as const;
export function productRank(slug:string){const index=productPriority.findIndex(x=>x===slug);return index<0?Infinity:index;}
export function rankProducts<T extends {slug:string}>(products:readonly T[]):T[]{return [...products].sort((a,b)=>productRank(a.slug)-productRank(b.slug));}
