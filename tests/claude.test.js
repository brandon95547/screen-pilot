import { describe, expect, it, vi } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { createClaude } from '../server/providers/claude.js';

const tabs = [{ id: '7', title: 'Inbox', url: 'https://mail.example.com/', active: true }];
const image = { mediaType: 'image/jpeg', data: 'AAAA', width: 1000, height: 800 };
const call = (id, name, input) => ({ type: 'tool_use', id, name, input, toolset_name: 'browser' });

function conversationWith(...responses) {
  const create = vi.fn();
  for (const response of responses) {
    if (response instanceof Error) create.mockRejectedValueOnce(response);
    else create.mockResolvedValueOnce(response);
  }
  const { start } = createClaude({ model: 'test-model', effort: 'low' }, { beta: { messages: { create } } });
  return { create, conversation: start({ platform: 'mac' }) };
}

describe('the Claude adapter', () => {
  it('turns the model’s calls into the extension’s actions', async () => {
    const { create, conversation } = conversationWith({
      stop_reason: 'tool_use',
      content: [
        { type: 'thinking', thinking: 'Opening the first email.', signature: 's' },
        call('a', 'left_click', { target: { type: 'coordinate', x: 10, y: 20 } }),
        call('b', 'read_page', {}),
        call('c', 'scroll', { target: { type: 'coordinate', x: 1, y: 2 }, scroll_direction: 'sideways' }),
        { type: 'tool_use', id: 'd', name: 'ask_user', input: { question: 'Which one?' } },
      ],
    });
    const reply = await conversation.send({ message: 'Open it', image, tabs });

    expect(reply.text).toBe('Opening the first email.');
    expect(reply.actions).toMatchObject([
      { id: 'a', type: 'click', x: 10, y: 20, button: 'left', count: 1 },
      { id: 'b', type: 'invalid' },
      { id: 'c', type: 'invalid' },
      { id: 'd', type: 'ask_user', question: 'Which one?' },
    ]);
    const [request] = create.mock.calls[0];
    expect(request.messages[0].content.map((block) => block.type)).toEqual(['text', 'text', 'image']);
    expect(request.tools[0].configs.read_page).toEqual({ enabled: false });
  });

  it('answers every call in the form the API asks for, keeping the history unchanged', async () => {
    const first = {
      stop_reason: 'tool_use',
      content: [
        call('a', 'new_tab', {}),
        call('b', 'navigate', { url: 'x.com' }),
        call('c', 'type', { text: 'hi' }),
        call('d', 'key', { text: 'Enter' }),
      ],
    };
    const { create, conversation } = conversationWith(first, {
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'Finished.' }],
    });
    await conversation.send({ message: 'Go', tabs });
    const opened = [
      ...tabs.map((tab) => ({ ...tab, active: false })),
      { id: '8', title: '', url: 'about:blank', active: true },
    ];
    const reply = await conversation.send({
      results: [
        { id: 'a', status: 'ok', text: '', tabs: opened, openedTabIds: ['8'] },
        { id: 'b', status: 'ok', text: '', tabs: opened, openedTabIds: [], image },
        { id: 'c', status: 'error', text: 'No field.', openedTabIds: [], image: { ...image, data: 'LATEST' } },
        { id: 'd', status: 'skipped', text: '', openedTabIds: [] },
      ],
    });

    expect(reply).toEqual({ text: 'Finished.', actions: [], done: true });
    const { messages } = create.mock.calls[1][0];
    expect(messages[1].content).toBe(first.content);
    const [newTab, navigate, type, key] = messages[2].content;
    expect(newTab.content).toEqual([
      {
        type: 'browser_state',
        tabs: [
          { tab_id: '7', title: 'Inbox', url: 'https://mail.example.com/' },
          { tab_id: '8', title: '', url: 'about:blank', active: true },
        ],
        state_changes: [{ type: 'tab_opened', tab_id: '8' }],
      },
    ]);
    expect(navigate.content.map((block) => block.type)).toEqual(['text', 'image', 'browser_state', 'image']);
    expect(navigate.content[3].source.data).toBe('LATEST'); // an error may not hold a picture
    expect(navigate.content[2]).not.toHaveProperty('state_changes');
    expect(type).toMatchObject({ is_error: true, content: 'Error: No field.', toolset_name: 'browser' });
    expect(key.content).toBe('Not executed: an earlier action in this turn failed.');
  });

  it('says in plain words what went wrong', async () => {
    const refused = new Anthropic.AuthenticationError(401, {}, 'bad key', new Headers());
    const { conversation } = conversationWith(refused, { stop_reason: 'refusal', content: [] });
    await expect(conversation.send({ message: 'Go', tabs })).rejects.toThrow('did not accept the API key');
    await expect(conversation.send({ message: 'Go', tabs })).rejects.toThrow('declined');
  });
});
