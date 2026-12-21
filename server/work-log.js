import { homedir } from 'node:os';
import { join } from 'node:path';
import { oneAtATime, oneLine, pageText, savePage } from './company-page.js';
import { UserError } from './errors.js';
import { atHome } from './files.js';

const LOG = 'Work log.md';
const OLDER = join('Work log archive', 'Older work.md');
// The model reads the whole log, and every later turn pays for it again.
const KEPT = 25;

const HEAD = `# Work log

What the AI has done, newest first. Only the last ${KEPT} jobs are here. Older ones are in ${OLDER}.

`;
const OLDER_HEAD = '# Older work\n\nMoved here from the work log, newest first.\n\n';

const linesOf = async (file) => (await pageText(file)).split('\n').filter((line) => line.startsWith('- '));

/** Adds one line to the company's work log, and moves the oldest out once it is full. */
export function createWorkLog({ folder, home = homedir(), now = () => new Date() }) {
  const add = oneAtATime(async (entry) => {
    const root = atHome(folder, home);
    const day = now().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    const lines = [`- ${day}: ${oneLine(entry)}`, ...(await linesOf(join(root, LOG)))];
    const older = lines.splice(KEPT);
    if (older.length) {
      const file = join(root, OLDER);
      await savePage(file, `${OLDER_HEAD}${[...older, ...(await linesOf(file))].join('\n')}\n`);
    }
    await savePage(join(root, LOG), `${HEAD}${lines.join('\n')}\n`);
    return {};
  });

  return function log(entry) {
    if (!folder) throw new UserError(403, 'No company folder is set, so there is no work log.');
    return add(entry);
  };
}
