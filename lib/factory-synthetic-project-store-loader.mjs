import { createRequire } from 'node:module';
import path from 'node:path';
import { isFactoryPreviewStorageEnabled } from './factory-synthetic-project-access.mjs';
import { createFactoryPreviewSupabaseStore } from './factory-preview-supabase-store.mjs';

// Keep node:sqlite out of Next's browser/server bundling graph. This loader is
// called only after the development-only route gate and loads the ESM store
// directly through Node 24's native module loader.
const repositoryRequire = createRequire(path.join(process.cwd(), 'package.json'));

export function factorySyntheticStoreFromEnvironment() {
  const storeModulePath = path.join(process.cwd(), 'lib', 'factory-synthetic-project-store.mjs');
  const storeModule = repositoryRequire(storeModulePath);
  return storeModule.factorySyntheticStoreFromEnvironment();
}

/** Create the dedicated durable Preview store; there is deliberately no dev-store fallback. */
export async function factoryPreviewStoreFromEnvironment() {
  if (!isFactoryPreviewStorageEnabled()) {
    throw Object.assign(new Error('Factory Preview storage requires explicit Vercel Preview configuration.'), { status: 404 });
  }
  const store = createFactoryPreviewSupabaseStore();
  try {
    await store.ready();
    return store;
  } catch (error) {
    await store.close().catch(() => {});
    throw error;
  }
}
