import { modifierBits } from './keys.js';

const SCROLL_NOTCH_PX = 120;
const DRAG_STEPS = 10;
const BUTTON_BITS = { left: 1, right: 2 };

const mouse = (cdp, type, point, extra) => cdp.send('Input.dispatchMouseEvent', { type, ...point, ...extra });

export const hover = (cdp, point) => mouse(cdp, 'mouseMoved', point);

export async function click(cdp, point, { button, count, modifiers: chord }) {
  const modifiers = modifierBits(chord);
  await mouse(cdp, 'mouseMoved', point, { modifiers });
  for (let clickCount = 1; clickCount <= count; clickCount += 1) {
    const press = { button, clickCount, modifiers };
    await mouse(cdp, 'mousePressed', point, { ...press, buttons: BUTTON_BITS[button] });
    await mouse(cdp, 'mouseReleased', point, press);
  }
}

export async function drag(cdp, from, to) {
  await hover(cdp, from);
  await mouse(cdp, 'mousePressed', from, { button: 'left', buttons: BUTTON_BITS.left, clickCount: 1 });
  for (let step = 1; step <= DRAG_STEPS; step += 1) {
    const part = step / DRAG_STEPS;
    const point = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
    await mouse(cdp, 'mouseMoved', point, { button: 'left', buttons: BUTTON_BITS.left });
  }
  await mouse(cdp, 'mouseReleased', to, { button: 'left', clickCount: 1 });
}

export function scroll(cdp, point, { direction, amount }) {
  const distance = amount * SCROLL_NOTCH_PX * (direction === 'up' || direction === 'left' ? -1 : 1);
  const sideways = direction === 'left' || direction === 'right';
  return mouse(cdp, 'mouseWheel', point, { deltaX: sideways ? distance : 0, deltaY: sideways ? 0 : distance });
}

export const type = (cdp, text) => cdp.send('Input.insertText', { text });

export async function press(cdp, { text, commands, ...key }) {
  await cdp.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...key, text, commands });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
}
