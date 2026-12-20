import { z } from 'zod';
import { CLIENT_WORDS_LIMIT } from './client-words';

const optionalAnswer = z.string().max(CLIENT_WORDS_LIMIT).refine(
  answer => answer.trim().length > 0 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(answer),
  'Provide nonempty text without unsupported control characters',
).optional();

// Preserve exact submitted text, including whitespace, punctuation and line breaks.
// Verification and permission to quote are separate authenticated review decisions.
export const ProposalDiscoveryInput = z.object({
  priority: optionalAnswer,
  currentProcess: optionalAnswer,
  impact: optionalAnswer,
  baseline: optionalAnswer,
  attempts: optionalAnswer,
  constraints: optionalAnswer,
  successMeasure: optionalAnswer,
  anythingElse: optionalAnswer,
}).strict().refine(value => Object.values(value).some(Boolean), 'Provide at least one proposal discovery answer');
