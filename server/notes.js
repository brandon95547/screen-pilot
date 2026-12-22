import { readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { oneAtATime, oneLine, pageText, savePage } from './company-page.js';
import { UserError } from './errors.js';
import { atHome } from './files.js';

// A notes page anywhere, by its name, and only by adding to its end: the model can't rewrite a
// policy or a workflow this way.
const NOTES_PAGE = / notes\.md$/i;

// A folder with a job description is that job's own: the model may write any page in it but that one.
const JOB_DESCRIPTION = 'job description.md';

const NOT_A_NOTES_PAGE =
  'Notes can only be added to a company page whose name ends in "notes", such as Market notes, or to a page in your own job folder.';
const NOT_A_JOB_FOLDER =
  'Pages can only be written in your own job folder, the one that holds your job description, and never the job description itself.';

const isJobDescription = (file) => basename(file).toLowerCase() === JOB_DESCRIPTION;

async function isJobFolder(folder) {
  const names = await readdir(folder).catch(() => []);
  return names.some((name) => name.toLowerCase() === JOB_DESCRIPTION);
}

/** The pages the model keeps for itself: dated notes, and the pages of its own job folder. */
export function createNotes({ folder, home = homedir(), now = () => new Date() }) {
  const inCompany = (path) => {
    const root = resolve(atHome(folder, home));
    const file = resolve(atHome(path, home));
    const inside = relative(root, file);
    return inside && !inside.startsWith('..') && !isAbsolute(inside) ? file : null;
  };
  const mayWrite = async (file) => !isJobDescription(file) && (await isJobFolder(dirname(file)));

  const add = oneAtATime(async (path, entry) => {
    const file = inCompany(path);
    if (!file || !(NOTES_PAGE.test(basename(file)) || (await mayWrite(file)))) {
      throw new UserError(403, NOT_A_NOTES_PAGE);
    }
    if (!(await stat(file).catch(() => null))?.isFile()) throw new UserError(404, 'There is no such notes page.');
    const day = now().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    const text = (await pageText(file)).replace(/\s*$/, '');
    await savePage(file, `${text}\n- ${day}: ${oneLine(entry)}\n`);
    return {};
  });

  // A whole page, new or replaced, in the folder of a page already there.
  const write = oneAtATime(async (beside, name, text) => {
    const near = inCompany(beside);
    const title = name.trim().replace(/\.md$/i, '');
    if (!near || !title || /[/\\]|^\./.test(title)) throw new UserError(403, NOT_A_JOB_FOLDER);
    const file = join(dirname(near), `${title}.md`);
    if (!(await mayWrite(file))) throw new UserError(403, NOT_A_JOB_FOLDER);
    await savePage(file, `${text.replace(/\s*$/, '')}\n`);
    return {};
  });

  const needsFolder = () => {
    if (!folder) throw new UserError(403, 'No company folder is set, so there are no pages to write.');
  };
  return {
    addNote({ path, entry }) {
      needsFolder();
      return add(path, entry);
    },
    writePage({ path, name, text }) {
      needsFolder();
      return write(path, name, text);
    },
  };
}
