import { otherFunctions } from './grid-actions.js';

// DeepSeek has no ready-made computer tool in its API, so the mouse and keyboard are described here,
// under the names that grid-actions.js translates.

const x = { type: 'integer', minimum: 0, maximum: 1000, description: 'Thousandths of the screenshot width.' };
const y = { type: 'integer', minimum: 0, maximum: 1000, description: 'Thousandths of the screenshot height.' };

const action = (name, description, properties = {}, required = Object.keys(properties)) => ({
  name,
  description,
  parameters: { type: 'object', properties, required },
});

const pageFunctions = [
  action('click', 'Click the middle of what is at this position.', { x, y }),
  action('double_click', 'Double-click at this position.', { x, y }),
  action('triple_click', 'Triple-click, which selects the line or everything in a text box.', { x, y }),
  action('right_click', 'Right-click at this position.', { x, y }),
  action('move', 'Move the mouse here without clicking, such as to open a menu that shows on hover.', { x, y }),
  action('drag_and_drop', 'Press at the start, move to the end and let go.', {
    start_x: x,
    start_y: y,
    end_x: x,
    end_y: y,
  }),
  action(
    'scroll',
    'Scroll what is at this position.',
    {
      x,
      y,
      direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
      magnitude_in_pixels: { type: 'integer', minimum: 1, description: '300 if left out.' },
    },
    ['x', 'y', 'direction'],
  ),
  action(
    'type',
    'Type into what has the focus. Click it first.',
    { text: { type: 'string' }, press_enter: { type: 'boolean', description: 'Press Enter afterwards.' } },
    ['text'],
  ),
  action('press_key', 'Press one key, such as Enter, Escape, Tab, Backspace or ArrowDown.', {
    key: { type: 'string' },
  }),
  action('hotkey', 'Press keys together, such as ["cmd", "a"].', {
    keys: { type: 'array', items: { type: 'string' }, minItems: 1 },
  }),
  action('wait', 'Wait for the page.', { seconds: { type: 'number', minimum: 0, maximum: 30 } }),
  action('take_screenshot', 'See the page as it is now, for when no screenshot came back.'),
  action('navigate', 'Go to a web address in the current tab.', { url: { type: 'string' } }),
  action('go_back', 'Go back one page.'),
  action('go_forward', 'Go forward one page.'),
];

export const tools = [...pageFunctions, ...otherFunctions].map((own) => ({ type: 'function', function: own }));

function read(input) {
  try {
    return JSON.parse(input || '{}');
  } catch {
    // Not an object, so it is answered as the wrong input.
    return input;
  }
}

export const toCall = ({ id, function: { name, arguments: input } }) => ({ id, name, arguments: read(input) });
