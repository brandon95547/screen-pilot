import { z } from 'zod';

// Claude's browser tools in, the extension's own actions out (docs/protocol.md), so the
// extension never learns which model is driving.

const TOOLSET = 'browser';
const HALTED = 'Not executed: an earlier action in this turn failed.';
const TAB_TOOLS = new Set(['new_tab', 'list_tabs', 'switch_tab', 'close_tab']);

// The page-markup tools are off: the model works by sight. The rest are ones the extension has no use for.
const OFF = [
  'read_page',
  'find',
  'get_page_text',
  'form_input',
  'scroll_to',
  'middle_click',
  'left_mouse_down',
  'left_mouse_up',
  'mouse_move',
  'hold_key',
];

export const tools = [
  {
    type: 'browser_toolset_20260801',
    configs: Object.fromEntries(OFF.map((name) => [name, { enabled: false }])),
  },
  {
    name: 'ask_user',
    description:
      'Ask the user one question, or ask them to do a step themselves in the page, and wait for their typed answer.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: { question: { type: 'string' } },
      required: ['question'],
      additionalProperties: false,
    },
  },
];

const point = z.object({ type: z.literal('coordinate'), x: z.number(), y: z.number() });
const tabId = { tab_id: z.string().optional() };
const at = ({ x, y }) => ({ x, y });

const click = (button, count) => [
  z.object({ target: point, modifiers: z.string().optional(), ...tabId }),
  ({ target, modifiers }) => ({ type: 'click', ...at(target), button, count, modifiers }),
];

const translations = {
  navigate: [z.object({ url: z.string().min(1), ...tabId }), ({ url }) => ({ type: 'navigate', url })],
  screenshot: [z.object(tabId), () => ({ type: 'screenshot' })],
  zoom: [
    z.object({ region: z.array(z.number()).length(4), ...tabId }),
    ({ region: [left, top, right, bottom] }) => ({ type: 'zoom', left, top, right, bottom }),
  ],
  left_click: click('left', 1),
  double_click: click('left', 2),
  triple_click: click('left', 3),
  right_click: click('right', 1),
  hover: [z.object({ target: point, ...tabId }), ({ target }) => ({ type: 'hover', ...at(target) })],
  left_click_drag: [
    z.object({ from: point, target: point, ...tabId }),
    ({ from, target }) => ({ type: 'drag', from: at(from), to: at(target) }),
  ],
  scroll: [
    z.object({
      target: point,
      scroll_direction: z.enum(['up', 'down', 'left', 'right']),
      scroll_amount: z.number().min(1).max(10).default(3),
      ...tabId,
    }),
    (input) => ({
      type: 'scroll',
      ...at(input.target),
      direction: input.scroll_direction,
      amount: input.scroll_amount,
    }),
  ],
  type: [z.object({ text: z.string(), ...tabId }), ({ text }) => ({ type: 'type', text })],
  key: [
    z.object({ text: z.string().min(1), repeat: z.number().int().min(1).max(100).default(1), ...tabId }),
    ({ text, repeat }) => ({ type: 'key', keys: text, repeat }),
  ],
  wait: [
    z.object({ duration: z.number().min(0).max(30), ...tabId }),
    ({ duration }) => ({ type: 'wait', seconds: duration }),
  ],
  new_tab: [z.object({}), () => ({ type: 'new_tab' })],
  list_tabs: [z.object({}), () => ({ type: 'list_tabs' })],
  switch_tab: [z.object({ tab_id: z.string().min(1) }), () => ({ type: 'switch_tab' })],
  close_tab: [z.object({ tab_id: z.string().min(1) }), () => ({ type: 'close_tab' })],
};

const askUser = [z.object({ question: z.string().min(1) }), ({ question }) => ({ type: 'ask_user', question })];

/** A call that can't be carried out becomes an `invalid` action, so it is still answered, in its place in the order. */
export function toAction(block) {
  const translation = block.toolset_name === TOOLSET ? translations[block.name] : block.name === 'ask_user' && askUser;
  if (!translation) return { id: block.id, type: 'invalid', message: `${block.name} is not available here.` };
  const [schema, translate] = translation;
  const input = schema.safeParse(block.input);
  if (!input.success) {
    return { id: block.id, type: 'invalid', message: `${block.name} was called with the wrong input.` };
  }
  return { id: block.id, tabId: input.data.tab_id, ...translate(input.data) };
}

export function toImage({ mediaType, data }) {
  return { type: 'image', source: { type: 'base64', media_type: mediaType, data } };
}

function toBrowserState(tabs, openedTabIds) {
  const opened = openedTabIds.filter((id) => tabs.some((tab) => tab.id === id));
  return {
    type: 'browser_state',
    tabs: tabs.map(({ id, title, url, active }) => ({ tab_id: id, title, url, ...(active && { active }) })),
    ...(opened.length && { state_changes: opened.map((id) => ({ type: 'tab_opened', tab_id: id })) }),
  };
}

function toToolResult(block, result) {
  const base = {
    type: 'tool_result',
    tool_use_id: block.id,
    ...(block.toolset_name && { toolset_name: block.toolset_name }),
  };
  if (result.status !== 'ok') {
    const content = result.status === 'skipped' ? HALTED : `Error: ${result.text}`;
    return { ...base, is_error: true, content };
  }
  const state = block.toolset_name && result.tabs && toBrowserState(result.tabs, result.openedTabIds);
  if (block.toolset_name && TAB_TOOLS.has(block.name)) return { ...base, content: [state] };
  return {
    ...base,
    content: [
      { type: 'text', text: result.text || 'Done.' },
      ...(result.image ? [toImage(result.image)] : []),
      ...(state ? [state] : []),
    ],
  };
}

const carriesImage = (block, result) => result.status === 'ok' && !(block.toolset_name && TAB_TOOLS.has(block.name));

/**
 * The answers to a turn's calls. The screen comes with the last one that was tried, but an error or a
 * tab change may not hold a picture, so then it goes with the last answer that may.
 */
export function toToolResults(blocks, results) {
  const answers = blocks.map((block, index) => toToolResult(block, results[index]));
  const stranded = results.findLast((result, index) => result.image && !carriesImage(blocks[index], result));
  const holder = results.findLastIndex((result, index) => carriesImage(blocks[index], result));
  if (stranded && holder !== -1) answers[holder].content.push(toImage(stranded.image));
  return answers;
}
