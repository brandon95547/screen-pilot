import { describe, expect, it, vi } from 'vitest';
import { Sessions } from '../server/sessions.js';

const step = (id) => ({ text: '', actions: [{ id, type: 'screenshot' }], done: false });

function setUp() {
  let time = 0;
  const send = vi.fn().mockResolvedValueOnce(step('a')).mockResolvedValue(step('b'));
  const sessions = new Sessions({ startConversation: () => ({ send }), now: () => time });
  return { sessions, send, at: (minutes) => (time = minutes * 60_000) };
}

describe('the sessions', () => {
  it('ends the results of each step with how long the task has run', async () => {
    const { sessions, send, at } = setUp();
    const { id } = await sessions.start({ task: 'Work for 5 minutes', tabs: [] });
    at(4.9);
    await sessions.continue(id, {
      results: [{ id: 'a', status: 'ok', text: '' }],
    });
    expect(send.mock.lastCall[0].results).toEqual([
      { id: 'a', status: 'ok', text: 'Time since the task began: 4 minutes.' },
    ]);
    at(5);
    await sessions.continue(id, { results: [{ id: 'b', status: 'ok', text: 'Saved.' }] });
    expect(send.mock.lastCall[0].results[0].text).toBe('Saved.\nTime since the task began: 5 minutes.');
  });

  it('starts the clock again with a new message', async () => {
    const { sessions, send, at } = setUp();
    const { id } = await sessions.start({ task: 'One', tabs: [] });
    at(30);
    await sessions.continue(id, { results: [{ id: 'a', status: 'ok', text: '' }] });
    send.mockResolvedValueOnce({ text: 'Done.', actions: [], done: true });
    await sessions.continue(id, { results: [{ id: 'b', status: 'ok', text: '' }] });
    await sessions.continue(id, { message: 'Two', tabs: [] });
    at(31);
    await sessions.continue(id, { results: [{ id: 'b', status: 'ok', text: '' }] });
    expect(send.mock.lastCall[0].results[0].text).toBe('Time since the task began: 1 minute.');
  });
});
