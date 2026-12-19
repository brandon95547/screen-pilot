import { describe, expect, it } from 'vitest';
import { isSubmit, modifierBits, parseKeys } from '../extension/browser/keys.js';

const parse = (keys, mac = true) => parseKeys(keys, { mac });

describe('parseKeys', () => {
  it('reads single keys, sequences and other names for them', () => {
    expect(parse('Return')[0]).toMatchObject({ key: 'Enter', text: '\r', modifiers: 0 });
    expect(parse('Backspace Backspace')).toHaveLength(2);
    expect(parse('F5')[0]).toMatchObject({ key: 'F5', windowsVirtualKeyCode: 116 });
  });

  it('turns ctrl into cmd for the editing shortcuts on a Mac only', () => {
    expect(parse('ctrl+a')[0]).toMatchObject({ modifiers: 4, commands: ['selectAll'] });
    expect(parse('ctrl+a', false)[0]).toMatchObject({ modifiers: 2 });
    expect(parse('ctrl+a', false)[0].commands).toBeUndefined();
  });

  it('types a character only when no command key is held', () => {
    expect(parse('cmd+k')[0].text).toBeUndefined();
    expect(parse('shift+a')[0].text).toBe('A');
    expect(parse('ctrl++', false)[0]).toMatchObject({ key: '+', modifiers: 2 });
  });

  it('refuses what is not a key', () => {
    expect(() => parse('hyperdrive')).toThrow('not a key');
    expect(() => modifierBits('banana')).toThrow('not a modifier');
  });

  it('counts cmd+Enter as submitting, but not shift+Enter', () => {
    expect(isSubmit(parse('cmd+Enter')[0])).toBe(true);
    expect(isSubmit(parse('shift+Enter')[0])).toBe(false);
  });
});
