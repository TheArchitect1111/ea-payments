import { z } from 'zod';

export const ContentInput = z.object({
  key: z.string().regex(/^[a-z0-9-]{1,80}$/),
  title: z.string().trim().min(1).max(200),
  visibility: z.enum(['staff', 'member']),
  body: z.string().max(250000).optional(),
  source: z.string().max(500).optional(),
  mediaType: z.string().max(100).optional(),
}).strict();
