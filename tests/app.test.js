import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.js';
import { Sessions } from '../server/sessions.js';

const ORIGIN = 'chrome-extension://screen-pilot';
const start = { task: 'Do it', platform: 'mac', tabs: [] };
const step = { text: '', actions: [{ id: 'a', type: 'screenshot' }], done: false };

let app, base, send, log;

beforeEach(async () => {
  send = vi.fn().mockResolvedValue(step);
  log = { error: vi.fn() };
  const sessions = new Sessions({ startConversation: () => ({ send, imageType: 'image/png' }), maxTurns: 2 });
  app = createApp({ sessions, allowedOrigin: ORIGIN, log });
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.address().port}`;
});
afterEach(() => new Promise((resolve) => app.close(resolve)));

async function post(path, body, origin = ORIGIN) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin && { origin }) },
    body: JSON.stringify(body),
  });
  return { status: response.status, ...(await response.json()) };
}

describe('the local server', () => {
  it.each([null, 'https://evil.example', 'chrome-extension://another', 'null'])(
    'turns away the origin %s',
    async (origin) => {
      for (const path of ['/sessions', '/sessions/x/turns']) expect((await post(path, start, origin)).status).toBe(403);
      const ended = await fetch(`${base}/sessions/x`, { method: 'DELETE', headers: origin ? { origin } : {} });
      expect(ended.status).toBe(403);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('refuses a request in the wrong form', async () => {
    expect((await post('/sessions', { task: '' })).status).toBe(400);
  });

  it('runs a task, and takes results only for the actions it asked for', async () => {
    const { id, imageType } = await post('/sessions', start);
    expect(imageType).toBe('image/png');
    expect((await post(`/sessions/${id}/turns`, { results: [{ id: 'other', status: 'ok' }] })).status).toBe(409);
    expect((await post(`/sessions/${id}/turns`, { message: 'Also this', tabs: [] })).status).toBe(409);
    send.mockResolvedValueOnce({ text: 'Done.', actions: [], done: true });
    expect(await post(`/sessions/${id}/turns`, { results: [{ id: 'a', status: 'ok' }] })).toMatchObject({ done: true });
    expect((await post(`/sessions/${id}/turns`, { message: 'Also this', tabs: [] })).status).toBe(200);
  });

  it('stops a task that takes too many turns', async () => {
    const { id } = await post('/sessions', start);
    const answer = { results: [{ id: 'a', status: 'ok' }] };
    expect((await post(`/sessions/${id}/turns`, answer)).status).toBe(200);
    expect(await post(`/sessions/${id}/turns`, answer)).toMatchObject({ status: 429 });
  });

  it('logs an unexpected error and keeps its details from the browser', async () => {
    send.mockRejectedValueOnce(new Error('secret detail'));
    const reply = await post('/sessions', start);
    expect(reply.status).toBe(500);
    expect(reply.error).not.toContain('secret');
    expect(log.error).toHaveBeenCalled();
  });
});
