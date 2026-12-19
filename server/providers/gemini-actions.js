import { z } from 'zod';

// Gemini's computer use functions in, the extension's own actions out (docs/protocol.md).

const GRID = 1000;
const SCROLL_NOTCH_PX = 120;

const noInput = { type: 'object', properties: {} };
const tabInput = { type: 'object', properties: { tab_id: { type: 'string' } }, required: ['tab_id'] };

export const tools = [
  {
    type: 'computer_use',
    environment: 'browser',
    enable_prompt_injection_detection: true,
    // The user's request is the go-ahead (docs/adr/0004). Gemini may still ask now and then.
    disabled_safety_policies: [
      'financial_transactions',
      'sensitive_data_modification',
      'communication_tool',
      'account_creation',
      'data_modification',
      'user_consent_management',
      'legal_terms_and_agreements',
    ],
    // Ones the extension has no use for.
    excluded_predefined_functions: ['middle_click', 'mouse_down', 'mouse_up', 'key_down', 'key_up'],
  },
  {
    type: 'function',
    name: 'ask_user',
    description:
      'Ask the user one question, or ask them to do a step themselves in the page, and wait for their typed answer.',
    parameters: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] },
  },
  { type: 'function', name: 'open_tab', description: 'Open an empty tab and go to it.', parameters: noInput },
  {
    type: 'function',
    name: 'list_tabs',
    description: 'List all the tabs the user has open, with the tab_id of each, to find one to switch to.',
    parameters: noInput,
  },
  {
    type: 'function',
    name: 'switch_tab',
    description: 'Go to another open tab.',
    // It only ever sees the newest picture, so what it read here would be lost without a note.
    parameters: {
      type: 'object',
      properties: {
        tab_id: { type: 'string' },
        remember: {
          type: 'string',
          description:
            'What you read on this page and still need, written out in full, such as a code or a name. Empty if nothing.',
        },
      },
      required: ['tab_id', 'remember'],
    },
  },
  { type: 'function', name: 'close_tab', description: 'Close one of your tabs.', parameters: tabInput },
];

const spot = { x: z.number(), y: z.number() };
const none = z.object({});
const tab = z.object({ tab_id: z.string().min(1) });

const click = (button, count) => [
  z.object(spot),
  ({ x, y }, place) => [{ type: 'click', ...place(x, y), button, count }],
];

// One call can stand for two actions, such as typing and then pressing Enter.
const translations = {
  click: click('left', 1),
  double_click: click('left', 2),
  triple_click: click('left', 3),
  right_click: click('right', 1),
  move: [z.object(spot), ({ x, y }, place) => [{ type: 'hover', ...place(x, y) }]],
  drag_and_drop: [
    z.object({ start_x: z.number(), start_y: z.number(), end_x: z.number(), end_y: z.number() }),
    (input, place) => [
      { type: 'drag', from: place(input.start_x, input.start_y), to: place(input.end_x, input.end_y) },
    ],
  ],
  scroll: [
    z.object({
      ...spot,
      direction: z.enum(['up', 'down', 'left', 'right']),
      magnitude_in_pixels: z.number().positive().default(300),
    }),
    ({ x, y, direction, magnitude_in_pixels: pixels }, place) => [
      { type: 'scroll', ...place(x, y), direction, amount: pixels / SCROLL_NOTCH_PX },
    ],
  ],
  type: [
    z.object({ text: z.string(), press_enter: z.boolean().default(false) }),
    ({ text, press_enter: enter }) => [
      { type: 'type', text },
      ...(enter ? [{ type: 'key', keys: 'Enter', repeat: 1 }] : []),
    ],
  ],
  press_key: [z.object({ key: z.string().min(1) }), ({ key }) => [pressing([key])]],
  hotkey: [z.object({ keys: z.array(z.string().min(1)).min(1) }), ({ keys }) => [pressing(keys)]],
  wait: [z.object({ seconds: z.number().min(0).max(30).default(1) }), ({ seconds }) => [{ type: 'wait', seconds }]],
  take_screenshot: [none, () => [{ type: 'screenshot' }]],
  navigate: [z.object({ url: z.string().min(1) }), ({ url }) => [{ type: 'navigate', url }]],
  go_back: [none, () => [{ type: 'navigate', url: 'back' }]],
  go_forward: [none, () => [{ type: 'navigate', url: 'forward' }]],
  ask_user: [z.object({ question: z.string().min(1) }), ({ question }) => [{ type: 'ask_user', question }]],
  open_tab: [none, () => [{ type: 'new_tab' }]],
  list_tabs: [none, () => [{ type: 'list_tabs' }]],
  switch_tab: [tab, ({ tab_id: tabId }) => [{ type: 'switch_tab', tabId }]],
  close_tab: [tab, ({ tab_id: tabId }) => [{ type: 'close_tab', tabId }]],
};

const pressing = (keys) => ({
  type: 'key',
  keys: keys.map((key) => (key === ' ' ? 'space' : key)).join('+'),
  repeat: 1,
});

function translate(call, picture) {
  const translation = Object.hasOwn(translations, call.name) && translations[call.name];
  if (!translation) return [{ type: 'invalid', message: `${call.name} is not available here.` }];
  const [schema, toActions] = translation;
  const input = schema.safeParse(call.arguments ?? {});
  if (!input.success) return [{ type: 'invalid', message: `${call.name} was called with the wrong input.` }];
  // Gemini gives positions on a grid of a thousand; the extension wants the picture's pixels.
  const place = (x, y) => ({ x: (x / GRID) * picture.width, y: (y / GRID) * picture.height });
  return toActions(input.data, place);
}

const confirmationFor = (call) => {
  const decision = call.arguments?.safety_decision;
  return decision?.decision === 'require_confirmation' ? decision.explanation || 'This step needs your OK.' : undefined;
};

/** The actions for one call. `picture` is the size of the last screenshot it was sent. */
export function toActions(call, picture) {
  return translate(call, picture).map((action, index) => ({
    id: `${call.id}/${index}`,
    ...(index === 0 && { note: call.arguments?.intent, confirm: confirmationFor(call) }),
    ...action,
  }));
}

/** One answer for a call, from the results of all its actions. */
export function toFunctionResult(call, results, page) {
  const failed = results.find((result) => result.status !== 'ok');
  const outcome = failed
    ? { error: failed.status === 'skipped' ? 'Not done: an earlier step failed.' : failed.text }
    : {
        ...(results[0].text && {
          outcome: results
            .map((result) => result.text)
            .filter(Boolean)
            .join(' '),
        }),
        // It went ahead, so the user said yes.
        ...(confirmationFor(call) && { safety_acknowledgement: true }),
      };
  return {
    type: 'function_result',
    name: call.name,
    call_id: call.id,
    ...(failed && { is_error: true }),
    result: [{ type: 'text', text: JSON.stringify({ ...page, ...outcome }) }],
  };
}
