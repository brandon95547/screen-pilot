import { homedir } from 'node:os';
import { join } from 'node:path';
import { oneAtATime, oneLine, pageText, savePage } from './company-page.js';
import { UserError } from './errors.js';
import { atHome } from './files.js';

const PAGE = join('Media Library', 'Published videos.md');
const HEAD = `# Published videos

Which platforms each video and series episode is on. If one can't go somewhere, it says why. The AI updates this page.
`;
const NONE = 'nothing recorded yet';
const ON = /^\s+On:(.*)$/;
const BLOCKED = /^\s+Can't go on:(.*)$/;

/** A platform in either line, without the note in brackets after it. */
const nameOf = (entry) => entry.split(' (')[0];

const key = (text) => oneLine(text).toLowerCase().normalize('NFC').replaceAll('’', "'");

const listed = (line, pattern, separator) => {
  const text = oneLine(pattern.exec(line)?.[1] ?? '');
  return text === NONE ? [] : text.split(separator).map(oneLine).filter(Boolean);
};

/** The lines under a video's title: where it is, and where it can't go. */
function readEntry(lines, at) {
  const entry = { size: 0, on: [], blocked: [] };
  for (let line = lines[at + 1]; ; line = lines[at + 1 + entry.size]) {
    if (ON.test(line)) entry.on = listed(line, ON, ',');
    else if (BLOCKED.test(line)) entry.blocked = listed(line, BLOCKED, ';');
    else return entry;
    entry.size += 1;
  }
}

const writeEntry = ({ on, blocked }) => [
  `  On: ${on.join(', ') || NONE}`,
  ...(blocked.length ? [`  Can't go on: ${blocked.join('; ')}`] : []),
];

/** Where a new video goes: at the end of the first list on the page, above the sections under it. */
const endOfList = (lines) => {
  const first = lines.findIndex((line) => line.startsWith('- '));
  const section = lines.findIndex((line, at) => at > first && line.startsWith('## '));
  let end = section < 0 ? lines.length : section;
  while (lines[end - 1] === '') end -= 1;
  return end;
};

/** Keeps the company's page of which platforms each video or series episode is on, and which it can't go on. An episode goes up over many posts, so it also says how far it has got. The rest of the page stays as the user left it. */
export function createPublishedVideos({ folder, home = homedir() }) {
  const mark = oneAtATime(async ({ videos, platform, status, reason, posts = 0 }) => {
    const file = join(atHome(folder, home), PAGE);
    const lines = ((await pageText(file)) || HEAD).trimEnd().split('\n');
    const added = [];
    for (const title of videos.map(oneLine)) {
      let at = lines.findIndex((line) => line.startsWith('- ') && key(line.slice(2)) === key(title));
      if (at < 0) {
        if (status === 'removed') continue;
        at = endOfList(lines);
        lines.splice(at, 0, ...(lines[at - 1].startsWith(' ') ? [] : ['']), `- ${title}`);
        at = lines.indexOf(`- ${title}`, at);
        added.push(title);
      }
      const { size, on, blocked } = readEntry(lines, at);
      const now = {
        on: on.filter((entry) => key(nameOf(entry)) !== key(platform)),
        blocked: blocked.filter((entry) => key(nameOf(entry)) !== key(platform)),
      };
      if (status === 'published') now.on.push(posts ? `${platform} (up to post ${posts})` : platform);
      // The separator and the brackets are the list's own.
      if (status === 'cannot') now.blocked.push(`${platform} (${oneLine(reason.replace(/[;()]/g, ' '))})`);
      lines.splice(at + 1, size, ...writeEntry(now));
    }
    await savePage(file, `${lines.join('\n')}\n`);
    return { added };
  });

  return async function markPublished(change) {
    if (!folder) throw new UserError(403, 'No company folder is set, so there is no list of published videos.');
    return mark(change);
  };
}
