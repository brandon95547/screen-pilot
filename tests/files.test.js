import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FoundFiles } from '../extension/agent/files.js';
import { createDocumentReader, createFileFinder } from '../server/files.js';

let home;
const log = { error: vi.fn() };
const add = (path, year) => {
  const full = join(home, path);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, 'x');
  utimesSync(full, new Date(year, 5), new Date(year, 5));
};

beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), 'files-'));
  add('Pictures/Golf/red shoes.jpg', 2024);
  add('Pictures/Golf/blue shoes.jpg', 2026);
  add('Pictures/cat.jpg', 2025);
  add('Pictures/.hidden/golf shoes.jpg', 2026);
  add('Pictures/Photos.photoslibrary/golf shoes.jpg', 2026);
  add('Private/golf shoes.jpg', 2026);
});
afterAll(() => rmSync(home, { recursive: true }));

describe('finding files', () => {
  const names = async (words, folders = ['~/Pictures']) =>
    (await createFileFinder({ folders, home, log })(words)).files.map((file) => file.shown);

  it('matches words in names and folders, the best and then the newest first, in its own folders only', async () => {
    expect(await names('Golf shoes')).toEqual(['~/Pictures/Golf/blue shoes.jpg', '~/Pictures/Golf/red shoes.jpg']);
    expect(await names('the red golf shoes')).toEqual(['~/Pictures/Golf/red shoes.jpg']);
    expect(await names('dog')).toEqual([]);
  });

  it('lists the newest when there are no words, and goes on past a folder that is missing', async () => {
    expect((await names('', ['~/Nowhere', '~/Pictures']))[1]).toBe('~/Pictures/cat.jpg');
    expect(log.error).toHaveBeenCalledOnce();
  });

  it('gives the model ids, and takes only those back', async () => {
    const found = new FoundFiles(createFileFinder({ folders: ['~/Pictures'], home, log }));
    expect(await found.find('cat')).toMatch(/^file-1: ~\/Pictures\/cat\.jpg \(Jun 1, 2025, 1 KB\)$/);
    expect(await found.find('cat')).toMatch(/^file-1:/);
    expect(found.pathsOf(['file-1'])).toEqual([join(home, 'Pictures/cat.jpg')]);
    expect(() => found.pathsOf([join(home, 'Private/golf shoes.jpg')])).toThrow('find_files first');
    expect(await found.find('dog')).toContain('No file matches');
  });
});

describe('reading documents', () => {
  const at = (path) => join(home, path);
  const read = (path, folders = ['~/Company']) => createDocumentReader({ folders, home })(at(path));

  beforeAll(() => {
    add('Company/Rules/Posting.md', 2026);
    add('Company/Logo.png', 2026);
    add('Company Secrets/Passwords.txt', 2026);
    symlinkSync(at('Company Secrets/Passwords.txt'), at('Company/Shortcut.txt'));
    writeFileSync(at('Company/Long.md'), 'a'.repeat(20_000));
  });

  it('reads the text documents of the company folder, and cuts a long one', async () => {
    expect(await read('Company/Rules/Posting.md')).toEqual({ text: 'x', more: false });
    const long = await read('Company/Long.md');
    expect([long.text.length, long.more]).toEqual([15_000, true]);
    await expect(read('Company/Logo.png')).rejects.toThrow('Only .md');
  });

  it('reads the other folders the user added, and goes on past one that is missing', async () => {
    add('Series/Episode.md', 2026);
    expect(await read('Series/Episode.md', ['~/Nowhere', '~/Company', '~/Series'])).toEqual({ text: 'x', more: false });
    await expect(read('Series/Episode.md')).rejects.toThrow('cannot be read');
  });

  it('reads nothing outside it, by any path', async () => {
    for (const path of [
      'Company Secrets/Passwords.txt',
      'Company/../Company Secrets/Passwords.txt',
      'Company/Shortcut.txt',
      'Company/None.md',
    ]) {
      await expect(read(path), path).rejects.toThrow('cannot be read');
    }
    await expect(createDocumentReader({ folders: [], home })(at('Company/Rules/Posting.md'))).rejects.toThrow(
      'No company folder',
    );
  });

  it('lets the model read only what its own search found', async () => {
    const reader = createDocumentReader({ folders: ['~/Company'], home });
    const found = new FoundFiles(createFileFinder({ folders: ['~/Company'], home, log }), reader);
    await expect(found.read('file-1')).rejects.toThrow('find_files first');
    await found.find('posting');
    expect(await found.read('file-1')).toBe('x');
  });
});
