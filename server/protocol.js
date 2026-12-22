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

export const fileRequest = z.object({ words: z.string().max(200) });

export const documentRequest = z.object({ path: z.string().min(1).max(4096) });

export const logRequest = z.object({ entry: z.string().trim().min(1).max(300) });

export const noteRequest = z.object({ path: z.string().min(1).max(4096), entry: z.string().trim().min(1).max(1000) });

export const pageWriteRequest = z.object({
  path: z.string().min(1).max(4096),
  name: z.string().trim().min(1).max(100),
  text: z.string().max(100_000),
});

export const searchRequest = z.object({ query: z.string().trim().min(1).max(500) });

export const pageRequest = z.object({
  url: z
    .string()
    .url()
    .max(8192)
    .regex(/^https?:\/\//i),
});

export const publishedRequest = z
  .object({
    videos: z.array(z.string().trim().min(1).max(150)).min(1).max(100),
    // A name and no more: it is joined into a list, and read again by a later task.
    platform: z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N} .&-]{0,29}$/u),
    status: z.enum(['published', 'cannot', 'removed']),
    reason: z.string().trim().max(80),
    posts: z.number().int().min(0).max(999).default(0),
  })
  .refine(({ status, reason }) => status !== 'cannot' || reason, 'Why it cannot go there is missing.');

export const turnRequest = z.union([
  z.object({ results: z.array(result).min(1).max(100) }),
  z.object({ message: z.string().trim().min(1).max(10_000), ...view }),
]);
