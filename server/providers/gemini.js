import { GoogleGenAI } from '@google/genai';
import { UserError } from '../errors.js';
import { toActions, toFunctionResult, tools } from './gemini-actions.js';
import { describeTabs, instructions, shortAddress } from './instructions.js';

const TIMEOUT_MS = 60_000;
// Half the tokens of the full-detail picture, with no loss in our tests (docs/adr/0002).
const PICTURE_DETAIL = 'medium';

const toImage = ({ mediaType, data }) => ({ type: 'image', mime_type: mediaType, data, resolution: PICTURE_DETAIL });

function toUserError(error) {
  const say = (message) => new UserError(502, message, { cause: error });
  const status = error.status ?? error.statusCode;
  // Google answers a wrong key with 400, not 401.
  if (status === 401 || status === 403 || /api key/i.test(error.message)) {
    return say('Gemini did not accept the API key. Check GEMINI_API_KEY in .env and restart the server.');
  }
  if (status === 429) return say('Gemini is busy, or this key has reached its limit. Try again shortly.');
  if (status >= 500) return say('Google had a problem on its side. Try again shortly.');
  if (status) return say(`Gemini refused the request (error ${status}). The server log says why.`);
  return say('Gemini could not be reached. Check the connection.');
}

const words = (steps) =>
  steps
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content ?? [])
    .filter((part) => part.type === 'text' && part.text.trim())
    .map((part) => part.text)
    .join('\n\n');

const MEMORY =
  '- You see only the newest screenshot. Before you leave a page, write down what you will need from it: the words you write stay with you, earlier pictures do not.';

class Conversation {
  // Gemini takes no other kind of picture with the result of an action.
  imageType = 'image/png';

  #history = [];
  #calls = [];
  #url = '';
  #tabs = '';
  #picture = { width: 0, height: 0 };

  constructor({ client, model, effort, system }) {
    Object.assign(this, { client, model, effort, system });
  }

  async send(input) {
    const page = this.#page(input.tabs ?? input.results?.findLast((result) => result.tabs)?.tabs);
    const image = input.image ?? input.results?.findLast((result) => result.image)?.image;
    if (image) this.#picture = { width: image.width, height: image.height };

    const asked = input.results
      ? this.#answer(input.results, page)
      : [{ type: 'user_input', content: [{ type: 'text', text: `${input.message}\n\n${JSON.stringify(page)}` }] }];
    const { status, steps } = await this.#request([
      ...this.#history,
      ...asked.with(-1, withImage(asked.at(-1), image)),
    ]);

    // Only the newest picture is ever sent. Every picture in the history would be paid for again at each step.
    this.#history.push(...asked, ...steps);
    const text = words(steps);
    if (status === 'requires_action') {
      this.#calls = steps
        .filter((step) => step.type === 'function_call')
        .map((call) => ({ call, actions: toActions(call, this.#picture) }));
      return { text, actions: this.#calls.flatMap(({ actions }) => actions), done: false };
    }
    if (status === 'completed') return { text: text || 'Done.', actions: [], done: true };
    throw new UserError(502, 'Gemini stopped partway through a step. Start the task again.', { cause: { status } });
  }

  /** The address Gemini needs with every answer, and the tabs when they have changed. */
  #page(tabs) {
    const before = this.#tabs;
    if (tabs) {
      this.#url = shortAddress(tabs.find((tab) => tab.active)?.url ?? '');
      this.#tabs = describeTabs(tabs);
    }
    return { url: this.#url, ...(this.#tabs !== before && { tabs: this.#tabs }) };
  }

  #answer(results, page) {
    let next = 0;
    return this.#calls.map(({ call, actions }, index) => {
      const own = results.slice(next, (next += actions.length));
      const last = index === this.#calls.length - 1;
      const listed = call.name === 'list_tabs' && own[0].tabs && { tabs: describeTabs(own[0].tabs) };
      return toFunctionResult(call, own, { ...(last ? page : { url: this.#url }), ...listed });
    });
  }

  async #request(input) {
    try {
      return await this.client.interactions.create(
        {
          model: this.model,
          // Google keeps no copy of the conversation for later; this server holds it.
          store: false,
          system_instruction: this.system,
          generation_config: { thinking_level: this.effort },
          tools,
          input,
        },
        { timeout_ms: TIMEOUT_MS },
      );
    } catch (error) {
      throw toUserError(error);
    }
  }
}

function withImage(step, image) {
  if (!image) return step;
  const part = step.type === 'user_input' ? 'content' : 'result';
  return { ...step, [part]: [...step[part], toImage(image)] };
}

const EFFORTS = ['minimal', 'low', 'medium', 'high'];

export function createGemini({ model = 'gemini-3.5-flash-lite', effort = 'low', geminiKey }, client) {
  if (!EFFORTS.includes(effort)) throw new Error(`EFFORT for Gemini must be one of: ${EFFORTS.join(', ')}.`);
  if (!client && !geminiKey) throw new Error('Set GEMINI_API_KEY in .env.');
  client ??= new GoogleGenAI({ apiKey: geminiKey });
  return {
    model,
    start: ({ platform }) =>
      new Conversation({ client, model, effort, system: `${instructions(platform)}\n${MEMORY}` }),
  };
}
