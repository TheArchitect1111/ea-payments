import { createStructuredBuilder } from './structured-builder.mjs';
import { attachWelcomeKitReview } from './welcome-kit-draft.mjs';

const baseReportBuilder = createStructuredBuilder({
  id: 'report',
  workOrderType: 'report',
  artifactKind: 'report_pack',
  deliverableType: 'report',
  planningKinds: ['executive_summary', 'deliverables_matrix', 'production_plan'],
  gateId: 'report-structure',
  title: 'ReportBuilder',
});

// Opt in only for an explicit evidence-bearing report work order; existing reports are unchanged.
export const reportBuilder = {
  ...baseReportBuilder,
  build(workOrder, context = {}, at = new Date().toISOString()) {
    const result = baseReportBuilder.build(workOrder, context, at);
    if (!result.ok || !Object.hasOwn(workOrder.payload || {}, 'welcomeKitEvidence')) return result;
    try { return attachWelcomeKitReview(result, workOrder, context, at); }
    catch { return { ok: false, drafts: [], detail: 'Welcome kit evidence invalid or incomplete; independent review required.' }; }
  },
};
