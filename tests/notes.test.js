import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createNotes } from '../server/notes.js';

let home, notes;
const now = () => new Date(2026, 11, 21, 12);
const page = (name) => join(home, 'Company', name);
const read = (name) => readFileSync(page(name), 'utf8');

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'notes-'));
  mkdirSync(join(home, 'Company', 'Researcher'), { recursive: true });
  mkdirSync(join(home, 'Company', 'Plans'), { recursive: true });
  writeFileSync(page('Researcher/Job description.md'), '# Researcher\n');
  writeFileSync(page('Researcher/Market notes.md'), '# Market notes\n\nWhat has been learned.\n\n');
  writeFileSync(page('Researcher/Trade log.md'), '# Trade log\n');
  writeFileSync(page('Plans/Reading notes.md'), '# Reading notes\n');
  writeFileSync(page('Plans/Plan.md'), '# Plan\n');
  writeFileSync(page('Workflows.md'), '# Workflows\n');
  notes = createNotes({ folder: '~/Company', home, now });
});
afterEach(() => rmSync(home, { recursive: true }));

describe('adding a note', () => {
  it('adds dated entries to the end, one line each, in the order they came', async () => {
    await Promise.all([
      notes.addNote({ path: '~/Company/Researcher/Market notes.md', entry: 'Breakouts on low volume fail often.' }),
      notes.addNote({ path: page('Researcher/Market notes.md'), entry: 'Two\n# Rules' }),
    ]);
    expect(read('Researcher/Market notes.md')).toBe(
      '# Market notes\n\nWhat has been learned.\n- Dec 21, 2026: Breakouts on low volume fail often.\n- Dec 21, 2026: Two # Rules\n',
    );
  });

  it('adds to a notes page outside a job folder, and to any page of a job folder', async () => {
    await notes.addNote({ path: page('Plans/Reading notes.md'), entry: 'One' });
    await notes.addNote({ path: page('Researcher/Trade log.md'), entry: 'Buy X at 10' });
    expect(read('Plans/Reading notes.md')).toBe('# Reading notes\n- Dec 21, 2026: One\n');
    expect(read('Researcher/Trade log.md')).toBe('# Trade log\n- Dec 21, 2026: Buy X at 10\n');
  });

  it.each([
    ['a page that is not for notes', 'Workflows.md'],
    ['a page of a folder with no job description', 'Plans/Plan.md'],
    ['the job description', 'Researcher/Job description.md'],
    ['a page outside the company folder', '../Market notes.md'],
    ['a page with the name in its folder only', 'Researcher/Market notes.md/x.md'],
  ])('refuses %s', async (_, name) => {
    await expect(notes.addNote({ path: page(name), entry: 'x' })).rejects.toMatchObject({ status: 403 });
    expect(read('Workflows.md')).toBe('# Workflows\n');
    expect(read('Researcher/Job description.md')).toBe('# Researcher\n');
  });

  it('makes no new page', async () => {
    await expect(notes.addNote({ path: page('Researcher/Other notes.md'), entry: 'x' })).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('writing a page', () => {
  const beside = () => page('Researcher/Job description.md');

  it('makes a page in the job folder, and replaces it whole', async () => {
    await notes.writePage({ path: beside(), name: 'Sectors', text: '# Sectors\n\nEnergy.' });
    await notes.writePage({ path: beside(), name: 'Sectors.md', text: '# Sectors\n\nEnergy and banks.\n\n\n' });
    expect(read('Researcher/Sectors.md')).toBe('# Sectors\n\nEnergy and banks.\n');
  });

  it.each([
    ['the job description', 'Job description'],
    ['the job description, named another way', 'job DESCRIPTION.md'],
    ['a page in another folder', '../Workflows'],
    ['a hidden page', '.env'],
    ['an empty name', '  '],
  ])('refuses %s', async (_, name) => {
    await expect(notes.writePage({ path: beside(), name, text: 'x' })).rejects.toMatchObject({ status: 403 });
    expect(read('Researcher/Job description.md')).toBe('# Researcher\n');
    expect(read('Workflows.md')).toBe('# Workflows\n');
  });

  it('refuses a folder with no job description, or outside the company folder', async () => {
    for (const path of [page('Plans/Plan.md'), page('Workflows.md'), join(home, 'Other', 'Job description.md')]) {
      await expect(notes.writePage({ path, name: 'New', text: 'x' })).rejects.toMatchObject({ status: 403 });
    }
    expect(existsSync(page('Plans/New.md'))).toBe(false);
    expect(existsSync(page('New.md'))).toBe(false);
  });
});

it('needs a company folder', () => {
  const none = createNotes({ home });
  expect(() => none.addNote({ path: 'x notes.md', entry: 'x' })).toThrow('No company folder');
  expect(() => none.writePage({ path: 'x.md', name: 'x', text: 'x' })).toThrow('No company folder');
});
