import { z } from 'zod';

// An empty line in .env means "use the default".
const withDefault = (schema, value) => z.preprocess((v) => (v === '' ? undefined : v), schema.default(value));

const schema = z.object({
  PROVIDER: withDefault(z.string(), 'gemini'),
  // Each provider has its own default for these two.
  MODEL: withDefault(z.string().optional(), undefined),
  EFFORT: withDefault(z.string().optional(), undefined),
  GEMINI_API_KEY: withDefault(z.string().optional(), undefined),
  MAX_TURNS: withDefault(z.coerce.number().int().positive(), 60),
  PORT: withDefault(z.coerce.number().int().positive(), 8765),
});

export function readConfig(env) {
  const { PROVIDER, MODEL, EFFORT, GEMINI_API_KEY, MAX_TURNS, PORT } = schema.parse(env);
  return {
    provider: PROVIDER,
    model: MODEL,
    effort: EFFORT,
    geminiKey: GEMINI_API_KEY,
    maxTurns: MAX_TURNS,
    port: PORT,
  };
}
