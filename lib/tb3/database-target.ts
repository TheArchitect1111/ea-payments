const PRODUCTION_SUPABASE_URL = 'https://dwygvwnjjaennksddniu.supabase.co';

/**
 * Resolve TB3's database target without allowing local/Preview traffic to fall
 * through to the shared or hard-coded production Supabase project.
 */
export function tb3DatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const explicit = env.TB3_SUPABASE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, '');

  const productionRuntime = env.VERCEL_ENV === 'production' ||
    (env.NODE_ENV === 'production' && env.VERCEL_ENV !== 'preview');
  if (!productionRuntime) return null;

  return (env.PEOPLE_SUPABASE_URL?.trim() || PRODUCTION_SUPABASE_URL).replace(/\/$/, '');
}
