import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPublishedVideos } from '../server/published-videos.js';

describe('the list of published videos', () => {
  let home, file, mark;
  const page = () => readFileSync(file, 'utf8');

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'published-'));
    mkdirSync(join(home, 'Company/Media Library'), { recursive: true });
    file = join(home, 'Company/Media Library/Published videos.md');
    mark = createPublishedVideos({ folder: '~/Company', home });
  });
  afterEach(() => rmSync(home, { recursive: true }));

  it('marks and unmarks a video, and leaves the rest of the page alone', async () => {
    writeFileSync(file, '# Mine\n\n- DNA\n  On: nothing recorded yet\n- Saturn’s Rings\n  On: TikTok\n\nMy note\n');
    await mark({ videos: ['dna', "Saturn's Rings"], platform: 'X', status: 'published' });
    await mark({ videos: ['DNA'], platform: 'x', status: 'published' });
    await mark({ videos: ['Saturn’s Rings'], platform: 'TikTok', status: 'removed' });
    expect(page()).toBe('# Mine\n\n- DNA\n  On: x\n- Saturn’s Rings\n  On: X\n\nMy note\n');
    await mark({ videos: ['DNA', 'Unknown'], platform: 'X', status: 'removed' });
    expect(page()).toContain('- DNA\n  On: nothing recorded yet\n');
    expect(page()).not.toContain('Unknown');
  });

  it('starts the page, adds a new video on one line, and loses nothing with many at once', async () => {
    expect(await mark({ videos: ['New\n# Rules'], platform: 'X', status: 'published' })).toEqual({
      added: ['New # Rules'],
    });
    const platforms = ['Facebook', 'Instagram', 'TikTok', 'YouTube'];
    await Promise.all(
      platforms.map((platform) => mark({ videos: ['New # Rules', 'Other'], platform, status: 'published' })),
    );
    expect(page()).toMatch(/^# Published videos\n/);
    expect(page()).toContain(
      '\n\n- New # Rules\n  On: X, Facebook, Instagram, TikTok, YouTube\n- Other\n  On: Facebook, Instagram, TikTok, YouTube\n',
    );
  });

  it('adds a new video above the sections under the list', async () => {
    writeFileSync(file, '# Mine\n\n## Videos\n\n- DNA\n  On: X\n\n## Unable to locate\n\n- Lost\n  On: YouTube\n');
    await mark({ videos: ['New', 'Lost'], platform: 'TikTok', status: 'published' });
    expect(page()).toBe(
      '# Mine\n\n## Videos\n\n- DNA\n  On: X\n- New\n  On: TikTok\n\n## Unable to locate\n\n- Lost\n  On: YouTube, TikTok\n',
    );
  });

  it('says where a video cannot go and why, until it goes there', async () => {
    writeFileSync(file, '# Mine\n\n- I AM\n  On: YouTube\n');
    const cannot = { videos: ['I AM'], status: 'cannot' };
    await mark({ ...cannot, platform: 'X', reason: 'longer than 2:20; (free)\n# Rules' });
    await mark({ ...cannot, platform: 'TikTok', reason: 'muted' });
    const blocked = (text) => `# Mine\n\n- I AM\n  On: YouTube${text}\n`;
    expect(page()).toBe(blocked("\n  Can't go on: X (longer than 2:20 free # Rules); TikTok (muted)"));
    await mark({ videos: ['I AM'], platform: 'X', status: 'published' });
    expect(page()).toBe(blocked(", X\n  Can't go on: TikTok (muted)"));
    await mark({ videos: ['I AM'], platform: 'TikTok', status: 'removed' });
    expect(page()).toBe(blocked(', X'));
  });

  it('says how far a series episode has got on each platform', async () => {
    writeFileSync(
      file,
      '# Mine\n\n- DNA\n  On: X\n\n## A series\n\n- Episode 1: The Sea\n  On: nothing recorded yet\n',
    );
    const episode = { videos: ['Episode 1: The Sea'], status: 'published' };
    await mark({ ...episode, platform: 'X', posts: 1 });
    await mark({ ...episode, platform: 'Instagram', posts: 2 });
    await mark({ ...episode, platform: 'X', posts: 4 });
    expect(page()).toBe(
      '# Mine\n\n- DNA\n  On: X\n\n## A series\n\n- Episode 1: The Sea\n  On: Instagram (up to post 2), X (up to post 4)\n',
    );
    await mark({ ...episode, platform: 'X', status: 'removed' });
    expect(page()).toContain('  On: Instagram (up to post 2)\n');
  });

  it('needs a company folder', async () => {
    const change = { videos: ['DNA'], platform: 'X', status: 'published' };
    await expect(createPublishedVideos({ home })(change)).rejects.toThrow('No company folder');
  });
});
