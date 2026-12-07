// Deterministic draft compiler. References are not image bytes or approval evidence.
export function compileFactoryPlan(input, catalog, standard) {
 const bad=reason=>({ok:false,reason});
 if (!input || typeof input!=="object" || Array.isArray(input)) return bad("invalid-input");
 if (!Array.isArray(catalog)||!Array.isArray(standard)||!standard.length||!standard.every(id=>catalog.includes(id))) return bad("invalid-canonical-registry");
 const allowed=["websiteDesign","portalDesign","businessRequirements","requiredModules"];
 if(Object.keys(input).some(k=>!allowed.includes(k))) return bad("unknown-input-field");
 const asset=(v)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===2&&typeof v.assetId==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}$/.test(v.assetId)&&typeof v.sha256==="string"&&/^[a-f0-9]{64}$/.test(v.sha256);
 if(!asset(input.websiteDesign)||!asset(input.portalDesign)) return bad("missing-design-reference");
 if(input.websiteDesign.assetId===input.portalDesign.assetId) return bad("distinct-designs-required");
 if(!Array.isArray(input.businessRequirements)||!input.businessRequirements.length||input.businessRequirements.length>20||input.businessRequirements.some(v=>typeof v!=="string"||!v.trim()||v.length>300)) return bad("missing-business-requirements");
 if(!Array.isArray(input.requiredModules)||input.requiredModules.length>catalog.length||input.requiredModules.some(v=>typeof v!=="string"||!catalog.includes(v))) return bad("unknown-module");
 const modules=[...new Set([...standard,...input.requiredModules])].sort();
 return {ok:true,plan:{version:1,principal:"factory",status:"draft",chassis:{profile:"canonical-portal",standardModules:[...standard].sort()},bricks:modules,designs:{website:{assetId:input.websiteDesign.assetId,sha256:input.websiteDesign.sha256},portal:{assetId:input.portalDesign.assetId,sha256:input.portalDesign.sha256}},requirements:input.businessRequirements.map(v=>v.trim()),workOrders:[{id:"verify-designs",kind:"design-verification",dependsOn:[]},{id:"website",kind:"website",dependsOn:["verify-designs"]},{id:"portal",kind:"portal",dependsOn:["verify-designs"]},...modules.map(id=>({id:"brick-"+id,kind:"brick",moduleId:id,dependsOn:["portal"]})),{id:"quality",kind:"qa",dependsOn:["website","portal",...modules.map(id=>"brick-"+id)]}],gates:["verify-asset-ownership-and-digest","interpret-image-content","confirm-requirement-coverage","verify-module-entitlements-and-integrations","independent-qa","human-release-approval"],dispatch:false}};
}
