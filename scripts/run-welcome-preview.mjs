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
  function identityFormat(raw) {
    let data;
    try { data=JSON.parse(raw); } catch { return 'invalid-json'; }
    const emails=new Set();
    for(const name of ['alpha','beta']){
      const row=data?.[name];
      if(!row || typeof row!=='object')return name+'-missing';
      const email=typeof row.email==='string'?row.email.trim().toLowerCase():'';
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return name+'-email-format';
      if(typeof row.passwordHash!=='string'||!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(row.passwordHash))return name+'-hash-format';
      emails.add(email);
    }
    return emails.size===2?'valid':'duplicate-email';
  }
  console.log('WELCOME PREVIEW FORMAT',identityFormat(process.env.EA_FACTORY_PREVIEW_IDENTITIES));
  const {spawnSync}=await import('node:child_process');
  const result=spawnSync(process.execPath,['--import','tsx','--eval',
    "const {factoryPreviewIdentityChecks}=require('./lib/factory-preview-identity.ts'); console.log('WELCOME PREVIEW IDENTITY CHECKS', JSON.stringify(factoryPreviewIdentityChecks()))"
  ],{stdio:'inherit'});
  if(result.status!==0)throw Error('Preview identity check could not run');
}
