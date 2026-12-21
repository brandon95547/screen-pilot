import { setTimeout as sleep } from 'node:timers/promises';
import { UserError } from '../errors.js';
import { toCall, tools } from './deepseek-actions.js';
import { NewestPictureConversation } from './newest-picture.js';

const ADDRESS = 'https://api.deepseek.com/chat/completions';
const TIMEOUT_MS = 90_000;
const MAX_TOKENS = 8_000;
const RETRY_AFTER_MS = [1_000, 3_000];

const PROBLEMS = {
  401: 'DeepSeek did not accept the API key. Check DEEPSEEK_API_KEY in .env and restart the server.',
  402: 'The DeepSeek account has run out of credit. Add some, or set PROVIDER=gemini in .env and restart the server.',
  429: 'DeepSeek is busy, or this key has reached its limit. Try again shortly.',
};

function toUserError(status, cause) {
  const message =
    PROBLEMS[status] ??
    (status >= 500
      ? 'DeepSeek had a problem on its side. Try again shortly.'
      : `DeepSeek refused the request (error ${status}). The server log says why.`);
  return new UserError(502, message, { cause });
}

const mayPass = (status) => status === 429 || status >= 500;

const asText = (text) => ({ type: 'text', text });

class DeepSeekWire {
  imageType = 'image/jpeg';

  constructor({ key, model, effort, fetch }) {
    Object.assign(this, { key, model, effort, fetch });
  }

  toMessage = (text) => ({ role: 'user', content: [asText(text)] });

  toAnswer = (call, answer) => ({ role: 'tool', tool_call_id: call.id, content: [asText(JSON.stringify(answer))] });

  withImage(message, { mediaType, data }) {
    const image = { type: 'image_url', image_url: { url: `data:${mediaType};base64,${data}` } };
    return { ...message, content: [...message.content, image] };
  }

  async ask(system, history) {
    const { choices } = await this.#request({
      model: this.model,
      max_tokens: MAX_TOKENS,
      ...(this.effort === 'none'
        ? { thinking: { type: 'disabled' } }
        : { thinking: { type: 'enabled' }, reasoning_effort: this.effort }),
      tools,
      messages: [{ role: 'system', content: system }, ...history],
    });
    const { message, finish_reason: reason } = choices[0];
    if (reason === 'content_filter') throw new UserError(422, 'DeepSeek declined to do this task.');
    if (reason !== 'stop' && reason !== 'tool_calls') {
      throw new UserError(502, 'DeepSeek stopped partway through a step. Start the task again.', { cause: { reason } });
    }
    // Kept whole: it refuses the next request without its own reasoning.
    return { entries: [message], text: message.content?.trim() ?? '', calls: (message.tool_calls ?? []).map(toCall) };
  }

  async #request(body, attempt = 0) {
    let response;
    try {
      response = await this.fetch(ADDRESS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return await response.json();
    } catch (cause) {
      throw new UserError(502, 'DeepSeek could not be reached. Check the connection.', { cause });
    }
    if (mayPass(response.status) && attempt < RETRY_AFTER_MS.length) {
      await response.body?.cancel();
      await sleep(RETRY_AFTER_MS[attempt]);
      return this.#request(body, attempt + 1);
    }
    const said = await response.text().catch(() => '');
    throw toUserError(response.status, { status: response.status, said: said.slice(0, 500) });
  }
}

const EFFORTS = ['none', 'low', 'high', 'max'];

export function createDeepSeek(
  { model = 'deepseek-flash', effort = 'low', deepseekKey: key },
  fetch = globalThis.fetch,
) {
  if (!EFFORTS.includes(effort)) throw new Error(`EFFORT for DeepSeek must be one of: ${EFFORTS.join(', ')}.`);
  if (!key) throw new Error('Set DEEPSEEK_API_KEY in .env.');
  const wire = new DeepSeekWire({ key, model, effort, fetch });
  return { model, start: (options) => new NewestPictureConversation(wire, options) };
}
