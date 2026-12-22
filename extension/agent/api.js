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
export const findFiles = (words, signal) => call('POST', '/files', { words }, signal);
export const readDocument = (path, signal) => call('POST', '/documents', { path }, signal);
export const logWork = (entry, signal) => call('POST', '/work-log', { entry }, signal);
export const markPublished = (change, signal) => call('POST', '/published-videos', change, signal);
export const addNote = (path, entry, signal) => call('POST', '/notes', { path, entry }, signal);
export const writePage = (path, name, text, signal) => call('POST', '/pages', { path, name, text }, signal);
export const searchWeb = (query, signal) => call('POST', '/web/search', { query }, signal);
export const readWebPage = (url, signal) => call('POST', '/web/page', { url }, signal);
export const endSession = (id) => call('DELETE', `/sessions/${id}`);
