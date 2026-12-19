// EA-only launch scope. Sandbox campaign endpoints are intentionally absent from this candidate.
const previewBranch='ea/bricks-launch-run1-20261208';
const eaHosts=new Set(['efficiencyarchitects.online','app.efficiencyarchitects.online']);
export function productAvailable(feature:'static-qr'|'agent-manager',host:string,env:Record<string,string|undefined>=process.env){
 if(env.VERCEL_ENV==='preview')return env.VERCEL_GIT_COMMIT_REF===previewBranch || (feature==='static-qr' && ['ea/dual-launch-integration-20261215','ea/final-storefront-launch-20261219'].includes(env.VERCEL_GIT_COMMIT_REF || ''));
 if(env.VERCEL_ENV!=='production')return false;
 if(!eaHosts.has(host.trim().toLowerCase()))return false;
 return feature==='static-qr'?env.EA_QR_STUDIO_STATIC_ENABLED==='1':env.EA_AGENT_MANAGER_ENABLED==='1';
}
