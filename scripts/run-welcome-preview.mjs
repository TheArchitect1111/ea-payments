// Branch-only harness. Never substitute elevated credentials or enable live delivery.
if (process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'preview' &&
    process.env.VERCEL_GIT_COMMIT_REF === 'ea/welcome-kit-hosted-cert-20261212') {
  const required = ['EA_FACTORY_PREVIEW_DATABASE_URL', 'EA_FACTORY_PREVIEW_DATABASE_CA_PEM',
    'EA_FACTORY_PREVIEW_CONTEXT_SECRET'];
  const missing = required.filter(key => !process.env[key]?.trim());
  if (process.env.EA_FACTORY_PREVIEW_STORAGE !== '1') missing.push('EA_FACTORY_PREVIEW_STORAGE');
  if (missing.length) throw Error('Hosted certification missing Preview configuration: ' + missing.join(', '));
  // Storage certification was recorded on 50aaa8c. Avoid re-publishing on UI builds.
  const {resolveFactoryPreviewOrganizationId}=await import('../lib/factory-synthetic-project-access.mjs');
  const mapped=['Alpha','Beta'].every(name=>{
    try{return resolveFactoryPreviewOrganizationId('recEaFactoryPreview'+name)==='org_preview_ea-factory-'+name.toLowerCase();}
    catch{return false;}
  });
  console.log('WELCOME PREVIEW TENANT MAP VERIFIED',mapped);
  console.log('WELCOME PREVIEW IDENTITIES CONFIGURED',Boolean(process.env.EA_FACTORY_PREVIEW_IDENTITIES?.trim()));
  const {spawnSync}=await import('node:child_process');
  const result=spawnSync(process.execPath,['--import','tsx','--eval',
    "const {factoryPreviewIdentityChecks}=require('./lib/factory-preview-identity.ts'); console.log('WELCOME PREVIEW IDENTITY CHECKS', JSON.stringify(factoryPreviewIdentityChecks()))"
  ],{stdio:'inherit'});
  if(result.status!==0)throw Error('Preview identity check could not run');
}
