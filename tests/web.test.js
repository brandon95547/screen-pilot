import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createWeb } from '../server/web.js';

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const result = (n, more) => ({
  title: `Result ${n}`,
  url: `https://example.com/${n}`,
  snippet: 'Short.',
  summary: `Summary ${n}.`,
  date: '2026-12-01T00:00:00+00:00',
  ...more,
});

describe('searching the web', () => {
  const fetch = vi.fn();
  const web = createWeb({ key: 'k', fetch });
  const sent = () => fetch.mock.calls.map(([address, { body, headers }]) => [address, JSON.parse(body), headers]);
  beforeEach(() => fetch.mockReset());

  it('lists the results with their dates, addresses and summaries', async () => {
    fetch.mockResolvedValueOnce(Response.json({ results: [result(1), result(2, { date: null, summary: '' })] }));
    const { text } = await web.search('nvidia earnings');
    expect(text.split('\n')).toEqual([
      '1. Result 1 (2026-12-01)',
      'https://example.com/1',
      'Summary 1.',
      '',
      '2. Result 2',
      'https://example.com/2',
      'Short.',
    ]);
    expect(sent()).toEqual([
      [
        'https://api.deepseek.com/v1/tools/search',
        { query: 'nvidia earnings', count: 10 },
        { 'Content-Type': 'application/json', Authorization: 'Bearer k' },
      ],
    ]);
  });

  it('says when nothing was found', async () => {
    fetch.mockResolvedValueOnce(Response.json({ results: [] }));
    expect((await web.search('zzz')).text).toBe('Nothing was found. Try other words.');
  });

  it('reads a page, and leaves out the end of a long one', async () => {
    fetch.mockResolvedValueOnce(Response.json({ title: 'Docs', content: 'x'.repeat(20_000) }));
    const { text } = await web.read('https://example.com/docs');
    expect(text.startsWith(`# Docs\n\n${'x'.repeat(15_000)}\n\n(The rest is left out`)).toBe(true);
    expect(sent()[0].slice(0, 2)).toEqual([
      'https://api.deepseek.com/v1/tools/fetch',
      { url: 'https://example.com/docs' },
    ]);
  });

  it('tries again when DeepSeek is busy, then gives up in a sentence', async () => {
    fetch.mockImplementation(async () => new Response('busy', { status: 429 }));
    await expect(web.search('x')).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/busy/) });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('sends the model to the browser for a page it cannot read', async () => {
    fetch.mockResolvedValueOnce(new Response('{}', { status: 404 }));
    await expect(web.read('https://example.com/x')).rejects.toThrow('Open it in the browser instead.');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('needs a DeepSeek key, and asks nothing without one', async () => {
    const none = vi.fn();
    await expect(createWeb({ fetch: none }).search('x')).rejects.toThrow('DEEPSEEK_API_KEY');
    expect(none).not.toHaveBeenCalled();
  });
});
