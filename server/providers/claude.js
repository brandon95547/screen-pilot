import Anthropic from '@anthropic-ai/sdk';
import { UserError } from '../errors.js';
import { toAction, toImage, tools, toToolResults } from './claude-actions.js';
import { describeTabs, instructions } from './instructions.js';

const BETAS = ['server-side-fallback-2026-07-01', 'thinking-display-updates-2026-08-18'];
const MAX_TOKENS = 16_000;
const TIMEOUT_MS = 120_000;

function toUserError(error) {
  const say = (status, message) => new UserError(status, message, { cause: error });
  if (error instanceof Anthropic.AuthenticationError) {
    return say(502, 'Claude did not accept the API key. Check ANTHROPIC_API_KEY in .env and restart the server.');
  }
  if (error instanceof Anthropic.RateLimitError) return say(502, 'Claude is busy for this account. Try again shortly.');
  if (error instanceof Anthropic.APIConnectionError)
    return say(502, 'Claude could not be reached. Check the connection.');
  if (error instanceof Anthropic.APIError) {
    return say(502, 'Claude could not take the request. The server log says why.');
  }
  // Without any credentials the SDK throws before it sends.
  if (error instanceof Anthropic.AnthropicError) {
    return say(502, 'No Claude API key is set. Add ANTHROPIC_API_KEY to .env and restart the server.');
  }
  return error;
}

/** A user message: the words first, then the screen, which makes clicks more accurate. */
function toMessage({ message, image, tabs }) {
  const screen = `The tabs you can use:\n${describeTabs(tabs)}\n${image ? 'The current tab now:' : 'The current tab has no web page open yet.'}`;
  return {
    role: 'user',
    content: [{ type: 'text', text: message }, { type: 'text', text: screen }, ...(image ? [toImage(image)] : [])],
  };
}

const words = (content) =>
  content
    .map((block) => (block.type === 'text' ? block.text : block.type === 'thinking' ? block.thinking : ''))
    .filter((text) => text.trim())
    .join('\n\n');

const ZOOM = '- Zoom in when text is too small to read with confidence.';

class Conversation {
  imageType = 'image/jpeg';

  #messages = [];
  #calls = [];

  constructor({ client, model, effort, system }) {
    Object.assign(this, { client, model, effort, system });
  }

  async send(input) {
    const asked = input.results
      ? { role: 'user', content: toToolResults(this.#calls, input.results) }
      : toMessage(input);
    const messages = [...this.#messages, asked];
    const response = await this.#request(messages);

    // Kept only once it has worked, and whole: the API needs its thinking blocks back unchanged.
    this.#messages = [...messages, { role: 'assistant', content: response.content }];
    const text = words(response.content);

    if (response.stop_reason === 'tool_use') {
      this.#calls = response.content.filter((block) => block.type === 'tool_use');
      return { text, actions: this.#calls.map(toAction), done: false };
    }
    if (response.stop_reason === 'end_turn') return { text: text || 'Done.', actions: [], done: true };
    if (response.stop_reason === 'refusal') throw new UserError(422, 'Claude declined to do this task.');
    throw new UserError(502, 'Claude stopped partway through a step. Start the task again.');
  }

  async #request(messages) {
    try {
      return await this.client.beta.messages.create(
        {
          model: this.model,
          max_tokens: MAX_TOKENS,
          betas: BETAS,
          fallbacks: 'default',
          thinking: { type: 'adaptive', display: 'updates' },
          output_config: { effort: this.effort },
          cache_control: { type: 'ephemeral' },
          system: this.system,
          tools,
          messages,
        },
        { timeout: TIMEOUT_MS },
      );
    } catch (error) {
      throw toUserError(error);
    }
  }
}

export function createClaude({ model = 'claude-opus-5-5', effort = 'medium' }, client = new Anthropic()) {
  return {
    model,
    start: ({ platform }) => new Conversation({ client, model, effort, system: `${instructions(platform)}\n${ZOOM}` }),
  };
}
