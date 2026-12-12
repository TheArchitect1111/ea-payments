// Branch-only harness. Never substitute elevated credentials or enable live delivery.
if (process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'preview' &&
    process.env.VERCEL_GIT_COMMIT_REF === 'ea/welcome-kit-hosted-cert-20261212') {
  const required = ['EA_FACTORY_PREVIEW_DATABASE_URL', 'EA_FACTORY_PREVIEW_DATABASE_CA_PEM',
    'EA_FACTORY_PREVIEW_CONTEXT_SECRET'];
  const missing = required.filter(key => !process.env[key]?.trim());
  if (process.env.EA_FACTORY_PREVIEW_STORAGE !== '1') missing.push('EA_FACTORY_PREVIEW_STORAGE');
  if (missing.length) throw Error('Hosted certification missing Preview configuration: ' + missing.join(', '));
  try {
    await import('./verify-hosted-welcome-kit.mjs');
  } catch {
    throw Error('Restricted Welcome Kit verifier could not initialize');
  }
}
