// Preview only. The caller still has to verify the signed actor and active DB membership.
const pairs = [
  ['recEaFactoryPreviewAlpha','ea-factory-preview-alpha','org_preview_ea-factory-alpha'],
  ['recEaFactoryPreviewBeta','ea-factory-preview-beta','org_preview_ea-factory-beta'],
];
export function certificationScope(env=process.env) {
  if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.EA_FACTORY_PREVIEW_STORAGE!=='1'||
    !['ea/final-release-preview-20261205','ea/dual-launch-integration-20261215'].includes(env.VERCEL_GIT_COMMIT_REF)||
    env.EA_CONNECT_646_PREVIEW!=='1'||env.EA_CONNECT_CARD_PREVIEW==='false'||
    env.EA_CONNECT_CARD_PREVIEW_TENANT) return null;
  let map;
  try { map=JSON.parse(env.EA_FACTORY_PREVIEW_TENANT_MAP_JSON) } catch { return null }
  if(!pairs.every(([id,,org])=>map?.[id]===org))return null;
  return {
    acceptsSlug:slug=>pairs.some(([,s])=>s===slug),
    acceptsTenant:org=>pairs.some(([,,o])=>o===org),
    resolve:id=>{
      const row=pairs.find(([key])=>key===id);
      if(!row)throw Error('Preview mapping unavailable');
      return row[2];
    }
  };
}
