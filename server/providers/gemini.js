import { GoogleGenAI } from '@google/genai';
import { UserError } from '../errors.js';
import { toCall, toFunctionResult, tools } from './gemini-actions.js';
import { NewestPictureConversation } from './newest-picture.js';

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

class GeminiWire {
  // Gemini takes no other kind of picture with the result of an action.
  imageType = 'image/png';

  constructor({ client, model, effort }) {
    Object.assign(this, { client, model, effort });
  }

  toMessage = (text) => ({ type: 'user_input', content: [{ type: 'text', text }] });

  toAnswer = toFunctionResult;

  withImage(step, image) {
    const part = step.type === 'user_input' ? 'content' : 'result';
    return { ...step, [part]: [...step[part], toImage(image)] };
  }

  async ask(system, input) {
    const { status, steps } = await this.#request(system, input);
    if (status !== 'requires_action' && status !== 'completed') {
      throw new UserError(502, 'Gemini stopped partway through a step. Start the task again.', { cause: { status } });
    }
    const calls = status === 'completed' ? [] : steps.filter((step) => step.type === 'function_call').map(toCall);
    return { entries: steps, text: words(steps), calls };
  }

  async #request(system, input) {
    try {
      return await this.client.interactions.create(
        {
          model: this.model,
          // Google keeps no copy of the conversation for later; this server holds it.
          store: false,
          system_instruction: system,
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

const EFFORTS = ['minimal', 'low', 'medium', 'high'];

export function createGemini({ model = 'gemini-3.5-flash-lite', effort = 'low', geminiKey }, client) {
  if (!EFFORTS.includes(effort)) throw new Error(`EFFORT for Gemini must be one of: ${EFFORTS.join(', ')}.`);
  if (!client && !geminiKey) throw new Error('Set GEMINI_API_KEY in .env.');
  client ??= new GoogleGenAI({ apiKey: geminiKey });
  const wire = new GeminiWire({ client, model, effort });
  return { model, start: (options) => new NewestPictureConversation(wire, options) };
}
