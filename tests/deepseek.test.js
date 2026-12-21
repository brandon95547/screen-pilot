import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeepSeek } from '../server/providers/deepseek.js';

vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const tabs = [{ id: '7', title: 'Inbox', url: 'https://mail.example.com/', active: true }];
const picture = (data) => ({ mediaType: 'image/jpeg', data, width: 1200, height: 800 });
const call = (id, name, input) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(input) } });
const reply = (message, finish_reason = message.tool_calls ? 'tool_calls' : 'stop') =>
  Response.json({ choices: [{ finish_reason, message: { role: 'assistant', content: '', ...message } }] });
const calls = (...tool_calls) => reply({ reasoning_content: 'Hm.', tool_calls });

describe('the DeepSeek adapter', () => {
  const fetch = vi.fn();
  const start = (config) => createDeepSeek({ deepseekKey: 'k', ...config }, fetch).start({ platform: 'mac' });
  const requests = () => fetch.mock.calls.map(([, { body }]) => JSON.parse(body));
  beforeEach(() => fetch.mockReset());

  it('turns its calls into actions in the picture’s pixels, and answers a garbled one', async () => {
    const garbled = { id: 'c', type: 'function', function: { name: 'go_back', arguments: '{"x' } };
    fetch.mockResolvedValueOnce(
      calls(call('a', 'click', { x: 500, y: 250 }), call('b', 'type', { text: 'hi', press_enter: true }), garbled),
    );
    const { actions, done } = await start().send({ message: 'Go', image: picture('A'), tabs });
    expect(done).toBe(false);
    expect(actions).toMatchObject([
      { id: 'a/0', type: 'click', x: 600, y: 200 },
      { id: 'b/0', type: 'type', text: 'hi' },
      { id: 'b/1', type: 'key', keys: 'Enter' },
      { id: 'c/0', type: 'invalid' },
    ]);
  });

  it('sends only the newest picture, and its own reasoning back', async () => {
    fetch
      .mockResolvedValueOnce(calls(call('a', 'click', { x: 1, y: 1 }), call('b', 'wait', { seconds: 1 })))
      .mockResolvedValueOnce(reply({ content: 'Finished.' }));
    const conversation = start();
    await conversation.send({ message: 'Go', image: picture('A'), tabs });
    const last = await conversation.send({
      results: [
        { id: 'a/0', status: 'error', text: 'This control is disabled.' },
        { id: 'b/0', status: 'skipped', tabs, image: picture('B') },
      ],
    });

    expect(last).toEqual({ text: 'Finished.', actions: [], done: true });
    const { messages, reasoning_effort, thinking } = requests()[1];
    expect({ reasoning_effort, thinking }).toEqual({ reasoning_effort: 'low', thinking: { type: 'enabled' } });
    expect(messages.map(({ role }) => role)).toEqual(['system', 'user', 'assistant', 'tool', 'tool']);
    expect(messages[2].reasoning_content).toBe('Hm.');
    expect(messages[3].tool_call_id).toBe('a');
    expect(messages[3].content[0].text).toContain('This control is disabled.');
    expect(messages[4].content[1].image_url.url).toBe('data:image/jpeg;base64,B');
    expect(JSON.stringify(messages).match(/image_url":\{/g)).toHaveLength(1);
  });

  it('goes on without a picture, and can ask for one', async () => {
    fetch
      .mockResolvedValueOnce(calls(call('a', 'read_document', { file_id: 'file-1' })))
      .mockResolvedValueOnce(calls(call('b', 'take_screenshot', {})));
    const conversation = start();
    await conversation.send({ message: 'Go', image: picture('A'), tabs });
    const next = await conversation.send({ results: [{ id: 'a/0', status: 'ok', text: 'Rules', tabs }] });
    expect(next.actions).toMatchObject([{ type: 'screenshot' }]);
    expect(JSON.stringify(requests()[1].messages)).not.toContain('image_url');
    expect(requests()[1].tools.map((tool) => tool.function.name)).toContain('take_screenshot');
  });

  it('tries again when DeepSeek is busy, but not for ever', async () => {
    const busy = () => new Response('busy', { status: 503 });
    fetch.mockResolvedValueOnce(busy()).mockResolvedValueOnce(reply({ content: 'Hello.' }));
    expect((await start().send({ message: 'Go', tabs })).text).toBe('Hello.');
    fetch.mockReset().mockImplementation(async () => busy());
    await expect(start().send({ message: 'Go', tabs })).rejects.toThrow('on its side');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it.each([
    [() => new Response('', { status: 401 }), 'did not accept the API key'],
    [() => new Response('', { status: 402 }), 'run out of credit'],
    [() => new Response('', { status: 400 }), 'refused the request (error 400)'],
    [() => Promise.reject(new TypeError('socket')), 'could not be reached'],
    [() => reply({}, 'length'), 'partway'],
    [() => reply({}, 'content_filter'), 'declined'],
  ])('says in plain words what went wrong', async (answer, message) => {
    fetch.mockImplementationOnce(async () => answer());
    await expect(start().send({ message: 'Go', tabs })).rejects.toThrow(message);
  });

  it('can do without thinking, and needs a key and a level of effort it knows', async () => {
    fetch.mockResolvedValueOnce(reply({ content: 'Hi.' }));
    await start({ effort: 'none' }).send({ message: 'Go', tabs });
    expect(requests()[0].thinking).toEqual({ type: 'disabled' });
    expect(() => createDeepSeek({})).toThrow('DEEPSEEK_API_KEY');
    expect(() => createDeepSeek({ effort: 'medium', deepseekKey: 'k' })).toThrow('EFFORT');
  });
});
