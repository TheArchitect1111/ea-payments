import 'server-only';
import {readBrickRecord,type BrickTenant} from '@/lib/bricks/durable';
import type {PlatformRole} from '@/lib/rbac';
import {welcomeKitRecordId,selectApprovedWelcomeKit} from './approved-welcome-kit.mjs';

/** No client-facing writer; publishing requires independently verified project/tenant binding and approval. */
export async function loadApprovedWelcomeKit(tenant:BrickTenant,role:PlatformRole) {
  try {
    const record=await readBrickRecord<BrickTenant & Record<string,unknown>>(tenant,welcomeKitRecordId(tenant,role));
    return selectApprovedWelcomeKit(record,tenant,role);
  } catch { return null; }
}
