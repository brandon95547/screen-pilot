import { setTimeout as sleep } from 'node:timers/promises';
import { UserError } from './errors.js';

// DeepSeek's Search and Fetch APIs. Its own web tools can't share a request with ours, so these run here
// as ordinary tools, for whichever model drives the browser. Each successful call costs $0.75 per 1,000.
const SEARCH = 'https://api.deepseek.com/v1/tools/search';
const FETCH = 'https://api.deepseek.com/v1/tools/fetch';
const TIMEOUT_MS = 60_000;
const RETRY_AFTER_MS = [1_000, 3_000];
const RESULTS = 10;
// A page is read whole by the model, and paid for again at every later step.
const LONGEST_PAGE = 15_000;

const NO_KEY = 'Web search needs DEEPSEEK_API_KEY in .env. Add it and restart the server.';

const PROBLEMS = {
  401: 'DeepSeek did not accept the API key. Check DEEPSEEK_API_KEY in .env and restart the server.',
  402: 'The DeepSeek account has run out of credit, so the web cannot be searched.',
  403: 'That page may not be read. Open it in the browser instead.',
  404: 'That page could not be read. Open it in the browser instead.',
};

const mayPass = (status) => status === 408 || status === 429 || status >= 500;

function toUserError(status, cause) {
  const message =
    PROBLEMS[status] ??
    (mayPass(status)
      ? 'DeepSeek search is busy or had a problem on its side. Try again shortly, or use the browser.'
      : `DeepSeek refused the search (error ${status}). The server log says why.`);
  return new UserError(502, message, { cause });
}

const dayOf = (date) => (date ? ` (${date.slice(0, 10)})` : '');

function describeResults(results) {
  if (!results.length) return 'Nothing was found. Try other words.';
  return results
    .map(
      (result, n) =>
        `${n + 1}. ${result.title}${dayOf(result.date)}\n${result.url}\n${result.summary || result.snippet}`,
    )
    .join('\n\n');
}

function describePage({ title, content }) {
  const text =
    content.length > LONGEST_PAGE
      ? `${content.slice(0, LONGEST_PAGE)}\n\n(The rest is left out, because it is too long.)`
      : content;
  return title ? `# ${title}\n\n${text}` : text;
}

/** Searching the web and reading a page, without opening either in the browser. */
export function createWeb({ key, fetch = globalThis.fetch }) {
  async function ask(address, body, attempt = 0) {
    if (!key) throw new UserError(503, NO_KEY);
    let response;
    try {
      response = await fetch(address, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return await response.json();
    } catch (cause) {
      throw new UserError(502, 'DeepSeek search could not be reached. Check the connection, or use the browser.', {
        cause,
      });
    }
    if (mayPass(response.status) && attempt < RETRY_AFTER_MS.length) {
      await response.body?.cancel();
      await sleep(RETRY_AFTER_MS[attempt]);
      return ask(address, body, attempt + 1);
    }
    const said = await response.text().catch(() => '');
    throw toUserError(response.status, { status: response.status, said: said.slice(0, 500) });
  }

  return {
    search: async (query) => ({ text: describeResults((await ask(SEARCH, { query, count: RESULTS })).results ?? []) }),
    read: async (url) => ({ text: describePage(await ask(FETCH, { url })) }),
  };
}
