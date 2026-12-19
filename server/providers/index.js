import { createClaude } from './claude.js';
import { createGemini } from './gemini.js';

// To add a model family, write an adapter with the same shape as these and name it here.
const providers = { claude: createClaude, gemini: createGemini };

/** The chosen model: its name, and `start`, which begins a conversation. */
export function createProvider(config) {
  const create = providers[config.provider];
  if (!create) throw new Error(`PROVIDER must be one of: ${Object.keys(providers).join(', ')}.`);
  return create(config);
}
