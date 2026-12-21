import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, relative, resolve, isAbsolute } from 'node:path';
import { oneAtATime, oneLine, pageText, savePage } from './company-page.js';
import { UserError } from './errors.js';
import { atHome } from './files.js';

// Only a page that is there for it, by its name, and only by adding to its end: the model can't
// rewrite a policy or a workflow this way.
const NOTES_PAGE = / notes\.md$/i;

const NOT_A_NOTES_PAGE = 'Notes can only be added to a company page whose name ends in "notes", such as Market notes.';

/** Adds a dated line to the end of one of the company's notes pages. */
export function createNotes({ folder, home = homedir(), now = () => new Date() }) {
  const add = oneAtATime(async (path, entry) => {
    const root = resolve(atHome(folder, home));
    const file = resolve(atHome(path, home));
    const inside = relative(root, file);
    if (!inside || inside.startsWith('..') || isAbsolute(inside) || !NOTES_PAGE.test(basename(file))) {
      throw new UserError(403, NOT_A_NOTES_PAGE);
    }
    if (!(await stat(file).catch(() => null))?.isFile()) throw new UserError(404, 'There is no such notes page.');
    const day = now().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    const text = (await pageText(file)).replace(/\s*$/, '');
    await savePage(file, `${text}\n- ${day}: ${oneLine(entry)}\n`);
    return {};
  });

  return function addNote({ path, entry }) {
    if (!folder) throw new UserError(403, 'No company folder is set, so there are no notes pages.');
    return add(path, entry);
  };
}
