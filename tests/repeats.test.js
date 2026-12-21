import { beforeEach, describe, expect, it } from 'vitest';
import { Repeats, StuckError } from '../extension/agent/repeats.js';

const page = { data: 'a page' };
const click = { id: '1', type: 'click', x: 100, y: 100, button: 'left', count: 1, note: 'Open the menu' };

describe('going in circles', () => {
  let repeats;
  const turn = async (action, image = page) => {
    await repeats.saw(image);
    return repeats.check(action);
  };
  beforeEach(() => (repeats = new Repeats()));

  it('warns at the third try of the same thing, and ends the task when that does not help', async () => {
    expect(await turn(click)).toBeNull();
    expect(await turn({ ...click, id: '2', x: 102, note: 'Try again' })).toBeNull();
    expect(await turn(click)).toMatch(/Do not repeat/);
    expect(await turn(click)).toMatch(/Do not repeat/);
    await expect(turn(click)).rejects.toThrow(StuckError);
  });

  it('notices two pages that take turns', async () => {
    const there = { id: '1', type: 'switch_tab', tabId: '1' };
    const back = { id: '2', type: 'switch_tab', tabId: '2' };
    for (let round = 0; round < 2; round += 1) {
      expect(await turn(there, { data: 'one' })).toBeNull();
      expect(await turn(back, { data: 'two' })).toBeNull();
    }
    expect(await turn(there, { data: 'one' })).toMatch(/Do not repeat/);
  });

  it('lets a click be repeated while the page changes', async () => {
    for (let count = 0; count < 10; count += 1) expect(await turn(click, { data: `${count} in the cart` })).toBeNull();
  });

  it('goes by what the page holds while a video changes every picture', async () => {
    const playing = async (frame, holds) => {
      await repeats.saw({ data: `frame ${frame}` }, holds);
      return repeats.check(click);
    };
    expect(await playing(1, 'crop')).toBeNull();
    expect(await playing(2, 'crop')).toBeNull();
    expect(await playing(3, 'crop, 9:16')).toBeNull();
    expect(await playing(4, 'crop')).toMatch(/Do not repeat/);
  });

  it('counts the same key several times in one turn as one try, and never minds waiting', async () => {
    await repeats.saw(page);
    const tab = { id: '1', type: 'key', keys: 'Tab', repeat: 1 };
    for (let count = 0; count < 5; count += 1) expect(repeats.check(tab)).toBeNull();
    for (let count = 0; count < 5; count += 1) expect(await turn({ id: '1', type: 'wait', seconds: 1 })).toBeNull();
  });

  it('tells one drag from another', async () => {
    const drag = (y) => ({ id: '1', type: 'drag', from: { x: 1, y }, to: { x: 9, y } });
    for (let y = 0; y < 5; y += 1) expect(await turn(drag(y * 50))).toBeNull();
  });

  it('starts afresh when the user says something new', async () => {
    for (let count = 0; count < 3; count += 1) await turn(click);
    repeats.reset();
    expect(await turn(click)).toBeNull();
  });
});
