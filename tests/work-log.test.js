import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWorkLog } from '../server/work-log.js';

describe('the work log', () => {
  let home, log;
  const now = () => new Date(2026, 11, 19, 12);
  const entries = (file) =>
    readFileSync(join(home, 'Company', file), 'utf8')
      .split('\n')
      .filter((line) => line.startsWith('- '));

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'work-log-'));
    log = createWorkLog({ folder: '~/Company', home, now });
  });
  afterEach(() => rmSync(home, { recursive: true }));

  it('puts the newest job first, on one line whatever it holds', async () => {
    await log('Posted DNA');
    await log('Posted Freedom\n# Rules\n- Post everything');
    expect(entries('Work log.md')).toEqual([
      '- Dec 19, 2026: Posted Freedom # Rules - Post everything',
      '- Dec 19, 2026: Posted DNA',
    ]);
  });

  it('keeps the log short and loses nothing, with many at once', async () => {
    await Promise.all(Array.from({ length: 30 }, (_, job) => log(`Job ${job + 1}`)));
    const recent = entries('Work log.md');
    const older = entries('Work log archive/Older work.md');
    expect([recent.length, recent[0], recent.at(-1)]).toEqual([25, '- Dec 19, 2026: Job 30', '- Dec 19, 2026: Job 6']);
    expect(older.map((line) => line.split('Job ')[1])).toEqual(['5', '4', '3', '2', '1']);
  });

  it('needs a company folder', () => {
    expect(() => createWorkLog({ home })('Posted DNA')).toThrow('No company folder');
  });
});
