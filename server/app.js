import { createServer } from 'node:http';
import { UserError } from './errors.js';
import {
  documentRequest,
  fileRequest,
  logRequest,
  noteRequest,
  pageRequest,
  pageWriteRequest,
  publishedRequest,
  searchRequest,
  startRequest,
  turnRequest,
} from './protocol.js';

const MAX_BODY_BYTES = 12 * 1024 * 1024;

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new UserError(413, 'That screenshot is too large to send.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new UserError(400, 'The request was not valid JSON.');
  }
}

function parse(schema, body) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new UserError(400, 'The request was not in the expected form.', { cause: parsed.error });
  return parsed.data;
}

/**
 * The local API the extension talks to. Any website can send requests to a port on this computer,
 * so every request must carry the extension's own origin, which a page cannot fake.
 */
export function createApp({
  sessions,
  findFiles,
  readDocument,
  logWork,
  markPublished,
  notes,
  web,
  allowedOrigin,
  log = console,
}) {
  const routes = [
    ['POST', /^\/sessions$/, async (request) => sessions.start(parse(startRequest, await readJson(request)))],
    [
      'POST',
      /^\/sessions\/([\w-]+)\/turns$/,
      async (request, id) => sessions.continue(id, parse(turnRequest, await readJson(request))),
    ],
    ['POST', /^\/files$/, async (request) => findFiles(parse(fileRequest, await readJson(request)).words)],
    ['POST', /^\/documents$/, async (request) => readDocument(parse(documentRequest, await readJson(request)).path)],
    ['POST', /^\/work-log$/, async (request) => logWork(parse(logRequest, await readJson(request)).entry)],
    [
      'POST',
      /^\/published-videos$/,
      async (request) => markPublished(parse(publishedRequest, await readJson(request))),
    ],
    ['POST', /^\/notes$/, async (request) => notes.addNote(parse(noteRequest, await readJson(request)))],
    ['POST', /^\/pages$/, async (request) => notes.writePage(parse(pageWriteRequest, await readJson(request)))],
    ['POST', /^\/web\/search$/, async (request) => web.search(parse(searchRequest, await readJson(request)).query)],
    ['POST', /^\/web\/page$/, async (request) => web.read(parse(pageRequest, await readJson(request)).url)],
    ['DELETE', /^\/sessions\/([\w-]+)$/, async (_request, id) => (sessions.end(id), {})],
  ];

  async function handle(request) {
    if (request.headers.origin !== allowedOrigin) throw new UserError(403, 'Only the Screen Pilot extension may ask.');
    for (const [method, pattern, handler] of routes) {
      const match = request.method === method && pattern.exec(request.url);
      if (match) return handler(request, ...match.slice(1));
    }
    throw new UserError(404, 'Not found.');
  }

  return createServer(async (request, response) => {
    const reply = (status, body) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    try {
      reply(200, await handle(request));
    } catch (error) {
      if (error.cause || !(error instanceof UserError)) log.error(error);
      const known = error instanceof UserError;
      reply(known ? error.status : 500, { error: known ? error.message : 'Something went wrong in the local server.' });
    }
  });
}
