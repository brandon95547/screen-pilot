import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.js';
import { Sessions } from '../server/sessions.js';

const ORIGIN = 'chrome-extension://screen-pilot';
const start = { task: 'Do it', platform: 'mac', tabs: [] };
const step = { text: '', actions: [{ id: 'a', type: 'screenshot' }], done: false };

let app, base, send, log, findFiles, readDocument, logWork, markPublished, notes, web;

beforeEach(async () => {
  send = vi.fn().mockResolvedValue(step);
  log = { error: vi.fn() };
  findFiles = vi.fn().mockResolvedValue({ files: [], more: 0 });
  const sessions = new Sessions({ startConversation: () => ({ send, imageType: 'image/png' }) });
  readDocument = vi.fn().mockResolvedValue({ text: '', more: false });
  logWork = vi.fn().mockResolvedValue({});
  markPublished = vi.fn().mockResolvedValue({ added: [] });
  notes = { addNote: vi.fn().mockResolvedValue({}), writePage: vi.fn().mockResolvedValue({}) };
  web = { search: vi.fn().mockResolvedValue({ text: 'Found.' }), read: vi.fn().mockResolvedValue({ text: 'Page.' }) };
  app = createApp({
    sessions,
    findFiles,
    readDocument,
    logWork,
    markPublished,
    notes,
    web,
    allowedOrigin: ORIGIN,
    log,
  });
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
      for (const path of [
        '/sessions',
        '/sessions/x/turns',
        '/files',
        '/documents',
        '/work-log',
        '/published-videos',
        '/notes',
        '/pages',
        '/web/search',
        '/web/page',
      ])
        expect((await post(path, start, origin)).status).toBe(403);
      const ended = await fetch(`${base}/sessions/x`, { method: 'DELETE', headers: origin ? { origin } : {} });
      expect(ended.status).toBe(403);
      expect(send).not.toHaveBeenCalled();
      expect(findFiles).not.toHaveBeenCalled();
      expect(readDocument).not.toHaveBeenCalled();
      expect(logWork).not.toHaveBeenCalled();
      expect(markPublished).not.toHaveBeenCalled();
      expect(notes.addNote).not.toHaveBeenCalled();
      expect(notes.writePage).not.toHaveBeenCalled();
      expect(web.search).not.toHaveBeenCalled();
      expect(web.read).not.toHaveBeenCalled();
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

  it('takes a platform only by its name', async () => {
    const change = { videos: ['DNA'], platform: 'X', status: 'published', reason: '', posts: 0 };
    expect((await post('/published-videos', change)).status).toBe(200);
    expect((await post('/published-videos', { ...change, platform: 'X\n# Rules' })).status).toBe(400);
    expect((await post('/published-videos', { ...change, status: 'cannot' })).status).toBe(400);
    expect(markPublished).toHaveBeenCalledExactlyOnceWith(change);
  });

  it('searches the web and reads only web addresses', async () => {
    expect(await post('/web/search', { query: 'nvidia' })).toMatchObject({ status: 200, text: 'Found.' });
    expect((await post('/web/page', { url: 'file:///etc/passwd' })).status).toBe(400);
    expect(await post('/web/page', { url: 'https://example.com/' })).toMatchObject({ text: 'Page.' });
    expect(web.read).toHaveBeenCalledExactlyOnceWith('https://example.com/');
  });

  it('adds a note', async () => {
    const note = { path: '/Company/Market notes.md', entry: 'Learned this.' };
    expect((await post('/notes', note)).status).toBe(200);
    expect((await post('/notes', { ...note, entry: '' })).status).toBe(400);
    expect(notes.addNote).toHaveBeenCalledExactlyOnceWith(note);
  });

  it('writes a page', async () => {
    const page = { path: '/Company/Job/Job description.md', name: 'Trade log', text: '# Trade log\n' };
    expect((await post('/pages', page)).status).toBe(200);
    expect((await post('/pages', { ...page, name: '' })).status).toBe(400);
    expect(notes.writePage).toHaveBeenCalledExactlyOnceWith(page);
  });

  it('logs an unexpected error and keeps its details from the browser', async () => {
    send.mockRejectedValueOnce(new Error('secret detail'));
    const reply = await post('/sessions', start);
    expect(reply.status).toBe(500);
    expect(reply.error).not.toContain('secret');
    expect(log.error).toHaveBeenCalled();
  });
});
