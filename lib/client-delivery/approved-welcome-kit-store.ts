import 'server-only';
import {readBrickRecord,type BrickTenant} from '@/lib/bricks/durable';
import type {PlatformRole} from '@/lib/rbac';
import {welcomeKitRecordId,selectApprovedWelcomeKit} from './approved-welcome-kit.mjs';

type GuideTask={title:string;route:string;steps:string[];expected:string};
export type ApprovedWelcomeKit={solution:string;outcome:string;firstTask:string;support:string;release:string;approvedAt:string;quickStart:GuideTask[];guide:GuideTask[];limitations:string[]};

/** No client-facing writer; publishing requires independently verified project/tenant binding and approval. */
export async function loadApprovedWelcomeKit(tenant:BrickTenant,role:PlatformRole):Promise<ApprovedWelcomeKit|null> {
  try {
    const record=await readBrickRecord<BrickTenant & Record<string,unknown>>(tenant,welcomeKitRecordId(tenant,role));
    return selectApprovedWelcomeKit(record,tenant,role) as ApprovedWelcomeKit|null;
  } catch { return null; }
}
