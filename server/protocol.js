import { z } from 'zod';

// What the extension may send. docs/protocol.md describes both directions.

const image = z.object({
  mediaType: z.enum(['image/jpeg', 'image/png']),
  data: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

const tab = z.object({
  id: z.string().min(1).max(100),
  title: z.string().max(4096),
  url: z.string().max(4096),
  active: z.boolean(),
});

const view = { image: image.optional(), tabs: z.array(tab).max(100) };

const result = z.object({
  id: z.string().min(1),
  status: z.enum(['ok', 'error', 'skipped']),
  text: z.string().max(20_000).default(''),
  image: image.optional(),
  tabs: z.array(tab).max(100).optional(),
  openedTabIds: z.array(z.string()).max(100).default([]),
});

export const startRequest = z.object({
  task: z.string().trim().min(1).max(10_000),
  platform: z.enum(['mac', 'other']),
  ...view,
});

export const turnRequest = z.union([
  z.object({ results: z.array(result).min(1).max(100) }),
  z.object({ message: z.string().trim().min(1).max(10_000), ...view }),
]);
