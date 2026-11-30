#!/usr/bin/env node
/** Fail-closed sync: record only verified *restrictions* from current Printful evidence.
 * Never marks a product available, verifies fulfillment, or enables checkout. */
import fs from "node:fs";
import path from "node:path";
const cwd=process.cwd();
const reportPath=path.join(cwd,"artifacts/tb3/tb3-fulfillment-readiness.json");
const manifestPath=path.join(cwd,"public/tb3/merch/manifest.json");
if(!fs.existsSync(reportPath)) throw Error("Live provider report not found. No catalog changes.");
const report=JSON.parse(fs.readFileSync(reportPath,"utf8"));
const catalog=JSON.parse(fs.readFileSync(manifestPath,"utf8"));
const restricted = new Map();
const trusted=report.storeId===18945233 &&
  report.currentApiProductsRetrieved===14 &&
  report.productCount===14 && report.variantCount===82 &&
  report.exactVariantMatches===82 && report.variantsWithFiles===82 &&
  report.currentProviderErrors?.length===0 &&
  report.products?.length===14 &&
  catalog.length===14 && catalog.every(p=>p.status==="coming_soon" && p.fulfillmentMappingVerified===false);
if(!trusted) throw Error("Current provider evidence does not match launch catalog. Catalog unchanged.");
for(const product of report.products){
 const match=catalog.find(p=>p.printfulProductId===product.productId);
 if(!match || match.variants.length!==product.variants.length || !product.providerRetrieved || !product.structuralProviderMatch)
   throw Error("Product evidence missing or inconsistent: "+product.name);
 for(const v of product.variants){
  const local=match.variants.find(x=>x.id===v.syncVariantId && x.catalogVariantId===v.catalogVariantId);
  if(!local || !v.exactIdsMatch || !v.printFileReferencesPresent) throw Error("Variant mapping mismatch: "+product.name);
  if(v.restricted===true) {
   const reason=v.isIgnored ? "ignored" : v.availabilityStatus;
   if(!["out_of_stock","temporary_out_of_stock","discontinued","ignored"].includes(reason))
     throw Error("Unexpected restriction: "+JSON.stringify(v));
   restricted.set(v.syncVariantId,reason);
  }
 }
}
if(restricted.size!==report.restrictedVariants)throw Error("Restriction count mismatch. Catalog unchanged.");
const newManifest=catalog.map(p=>({...p,variants:p.variants.map(v=>{
 const reason=restricted.get(v.id);
 if(!reason)return v;
 return {...v,availabilityStatus:reason};
})}));
if (newManifest.some(p=>p.status!=="coming_soon"||p.fulfillmentMappingVerified!==false))
 throw Error("Checkout gate changed unexpectedly.");
fs.writeFileSync(manifestPath,JSON.stringify(newManifest,null,2)+"\n");
console.log("LIVE AVAILABILITY RESTRICTIONS APPLIED: "+restricted.size);
for(const p of newManifest)for(const v of p.variants)
 if(restricted.has(v.id)) console.log(p.name+" | "+v.size+" | "+v.id+" | "+restricted.get(v.id));
console.log("All products stay COMING SOON. No availability approvals, charges or orders.");
