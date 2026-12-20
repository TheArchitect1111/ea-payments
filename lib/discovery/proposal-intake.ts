import { z } from 'zod';

const optionalAnswer = z.string().trim().min(1).max(1200).optional();

// As submitted by the prospect. Verification and quote permission are
// separate review actions, never accepted from this request body.
export const ProposalDiscoveryInput = z.object({
  priority: optionalAnswer,
  impact: optionalAnswer,
  baseline: optionalAnswer,
  constraints: optionalAnswer,
  successMeasure: optionalAnswer,
}).strict().refine(value => Object.values(value).some(Boolean), 'Provide at least one proposal discovery answer');
