import { SERVER } from '../config.js';

const UNREACHABLE = 'The local server is not running. Start it with "npm start" in the screen-pilot folder.';

async function call(method, path, body, signal) {
  let response;
  try {
    response = await fetch(`${SERVER}${path}`, {
      method,
      signal,
      headers: { 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(UNREACHABLE, { cause: error });
  }
  const reply = await response.json();
  if (!response.ok) throw new Error(reply.error);
  return reply;
}

export const startSession = (request, signal) => call('POST', '/sessions', request, signal);
export const sendTurn = (id, request, signal) => call('POST', `/sessions/${id}/turns`, request, signal);
export const endSession = (id) => call('DELETE', `/sessions/${id}`);
