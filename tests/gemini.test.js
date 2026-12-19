import { describe, expect, it, vi } from 'vitest';
import { createGemini } from '../server/providers/gemini.js';

const tabs = [{ id: '7', title: 'Inbox', url: 'https://mail.example.com/', active: true }];
const picture = (data) => ({ mediaType: 'image/png', data, width: 1200, height: 800 });
const call = (id, name, input) => ({ type: 'function_call', id, name, arguments: input });
const asks = (...steps) => ({ status: 'requires_action', steps });
const ok = (id, more) => ({ id, status: 'ok', text: '', openedTabIds: [], ...more });

function conversationWith(...responses) {
  const create = vi.fn();
  for (const response of responses) {
    if (response instanceof Error) create.mockRejectedValueOnce(response);
    else create.mockResolvedValueOnce(response);
  }
  const conversation = createGemini({}, { interactions: { create } }).start({ platform: 'mac' });
  return { create, conversation };
}
const pictures = (request) => JSON.stringify(request.input).match(/"type":"image"/g)?.length ?? 0;
const answerOf = (step) => JSON.parse(step.result[0].text);

describe('the Gemini adapter', () => {
  it('turns its calls into the extension’s actions, in the picture’s pixels', async () => {
    const risky = { decision: 'require_confirmation', explanation: 'It sends a message.' };
    const { conversation } = conversationWith(
      asks(
        call('a', 'click', { x: 500, y: 250, intent: 'Open the email', safety_decision: risky }),
        call('b', 'type', { text: 'hi', press_enter: true }),
        call('c', 'hotkey', { keys: ['Meta', 'a'] }),
        call('d', 'scroll', { x: 0, y: 0, direction: 'down', magnitude_in_pixels: 240 }),
        call('e', 'constructor', {}),
        call('f', 'click', { x: 'left' }),
      ),
    );
    const { actions } = await conversation.send({ message: 'Go', image: picture('A'), tabs });
    expect(actions).toMatchObject([
      { id: 'a/0', type: 'click', x: 600, y: 200, note: 'Open the email', confirm: 'It sends a message.' },
      { id: 'b/0', type: 'type', text: 'hi' },
      { id: 'b/1', type: 'key', keys: 'Enter' },
      { id: 'c/0', type: 'key', keys: 'Meta+a' },
      { id: 'd/0', type: 'scroll', amount: 2 },
      { id: 'e/0', type: 'invalid' },
      { id: 'f/0', type: 'invalid' },
    ]);
  });

  it('sends only the newest picture, and keeps the rest of the history', async () => {
    const thought = { type: 'thought', signature: 's' };
    const click = { x: 1, y: 1 };
    const { create, conversation } = conversationWith(
      asks(thought, call('a', 'click', click)),
      asks(call('b', 'click', click)),
      { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Finished.' }] }] },
    );
    await conversation.send({ message: 'Go', image: picture('A'), tabs });
    await conversation.send({ results: [ok('a/0', { tabs, image: picture('B') })] });
    const reply = await conversation.send({ results: [ok('b/0', { tabs, image: picture('C') })] });

    expect(reply).toEqual({ text: 'Finished.', actions: [], done: true });
    const requests = create.mock.calls.map(([request]) => request);
    expect(requests.map(pictures)).toEqual([1, 1, 1]);
    expect(requests[2].input.at(-1).result[1]).toMatchObject({ data: 'C', resolution: 'medium' });
    expect(requests[2].input).toContainEqual(thought);
    expect(requests[2].store).toBe(false);
    expect(answerOf(requests[2].input.at(-1))).toEqual({ url: 'https://mail.example.com/' });
  });

  it('gives each call one answer, with its address, its error and the user’s consent', async () => {
    const safety_decision = { decision: 'require_confirmation', explanation: 'Sends.' };
    const { create, conversation } = conversationWith(
      asks(
        call('a', 'click', { x: 1, y: 1, safety_decision }),
        call('b', 'type', { text: 'hi', press_enter: true }),
        call('c', 'wait', {}),
      ),
      { status: 'completed', steps: [] },
    );
    await conversation.send({ message: 'Go', image: picture('A'), tabs });
    await conversation.send({
      results: [
        ok('a/0', { tabs }),
        ok('b/0', { tabs }),
        { id: 'b/1', status: 'error', text: 'The user declined this step.', image: picture('B') },
        { id: 'c/0', status: 'skipped' },
      ],
    });
    const answers = create.mock.calls[1][0].input.slice(-3);
    const url = 'https://mail.example.com/';
    expect(answers.map((step) => [step.call_id, step.is_error ?? false])).toEqual([
      ['a', false],
      ['b', true],
      ['c', true],
    ]);
    expect(answerOf(answers[0])).toEqual({ url, safety_acknowledgement: true });
    expect(answerOf(answers[1])).toEqual({ url, error: 'The user declined this step.' });
    expect(answers[2].result[1].data).toBe('B');
  });

  it('passes on the open tabs when asked, whatever is called after it', async () => {
    const { conversation, create } = conversationWith(asks(call('a', 'list_tabs', {}), call('b', 'wait', {})), {
      status: 'completed',
      steps: [],
    });
    await conversation.send({ message: 'Go', tabs });
    const all = [...tabs, { id: '9', title: 'Shop', url: 'https://shop.example.com', active: false }];
    await conversation.send({ results: [ok('a/0', { tabs: all }), ok('b/0', { tabs })] });
    const answer = create.mock.calls[1][0].input.at(-2);
    expect(JSON.parse(answer.result[0].text).tabs).toContain('tab_id 9: "Shop"');
  });

  it('says in plain words what went wrong', async () => {
    const failure = (status, message) => Object.assign(new Error(message), { status });
    const { conversation } = conversationWith(
      failure(400, 'API key not valid'),
      failure(429, ''),
      failure(400, 'Invalid value'),
      failure(503, ''),
      new Error('socket'),
    );
    const go = () => conversation.send({ message: 'Go', tabs });
    await expect(go()).rejects.toThrow('did not accept the API key');
    await expect(go()).rejects.toThrow('limit');
    await expect(go()).rejects.toThrow('refused the request (error 400)');
    await expect(go()).rejects.toThrow('on its side');
    await expect(go()).rejects.toThrow('could not be reached');
  });

  it('needs a key and a level of effort it knows', () => {
    expect(() => createGemini({})).toThrow('GEMINI_API_KEY');
    expect(() => createGemini({ effort: 'max', geminiKey: 'k' })).toThrow('EFFORT');
  });
});
