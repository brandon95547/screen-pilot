import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createNotes } from '../server/notes.js';

describe('the notes pages', () => {
  let home, addNote;
  const now = () => new Date(2026, 11, 21, 12);
  const page = (name) => join(home, 'Company', name);

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'notes-'));
    mkdirSync(join(home, 'Company', 'Stockbroker'), { recursive: true });
    writeFileSync(page('Stockbroker/Market notes.md'), '# Market notes\n\nWhat has been learned.\n\n');
    writeFileSync(page('Workflows.md'), '# Workflows\n');
    addNote = createNotes({ folder: '~/Company', home, now });
  });
  afterEach(() => rmSync(home, { recursive: true }));

  it('adds dated entries to the end, one line each, in the order they came', async () => {
    await Promise.all([
      addNote({ path: '~/Company/Stockbroker/Market notes.md', entry: 'Breakouts on low volume fail often.' }),
      addNote({ path: page('Stockbroker/Market notes.md'), entry: 'Two\n# Rules' }),
    ]);
    expect(readFileSync(page('Stockbroker/Market notes.md'), 'utf8')).toBe(
      '# Market notes\n\nWhat has been learned.\n- Dec 21, 2026: Breakouts on low volume fail often.\n- Dec 21, 2026: Two # Rules\n',
    );
  });

  it.each([
    ['a page that is not for notes', 'Workflows.md'],
    ['a page outside the company folder', '../Market notes.md'],
    ['a page with the name in its folder only', 'Stockbroker/Market notes.md/x.md'],
  ])('refuses %s', async (_, name) => {
    await expect(addNote({ path: page(name), entry: 'x' })).rejects.toMatchObject({ status: 403 });
    expect(readFileSync(page('Workflows.md'), 'utf8')).toBe('# Workflows\n');
  });

  it('makes no new page', async () => {
    await expect(addNote({ path: page('Stockbroker/Other notes.md'), entry: 'x' })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('needs a company folder', () => {
    expect(() => createNotes({ home })({ path: 'x notes.md', entry: 'x' })).toThrow('No company folder');
  });
});
