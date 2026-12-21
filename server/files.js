import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { UserError } from './errors.js';

const MOST_FOUND = 20;
const LONGEST_MS = 8_000;
const READABLE = /\.(md|txt|csv)$/i;
const MOST_BYTES = 1e6;
// Every later turn pays for it again.
const MOST_CHARACTERS = 15_000;
// Not folders to a person: a photo library, an app, a project's packages.
const CLOSED = /^(\.|node_modules$)|\.(app|photoslibrary|bundle|framework)$/i;

export const atHome = (folder, home) => folder.replace(/^~(?=\/|\\|$)/, home);

const wordsOf = (text) =>
  text
    .toLowerCase()
    .normalize('NFC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

async function* filesIn(folder, deadline, log) {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    // One that is missing or closed to us doesn't hide what the others hold.
    log.error(`Could not look in a folder: ${error.code}`);
    return;
  }
  for (const entry of entries) {
    if (Date.now() > deadline) return;
    if (CLOSED.test(entry.name)) continue;
    if (entry.isDirectory()) yield* filesIn(join(folder, entry.name), deadline, log);
    else if (entry.isFile()) yield join(folder, entry.name);
  }
}

/**
 * Looks for files by the words in their names and folders, in these folders only. Those that match the
 * most words come first, and then the newest. No words at all means the newest files.
 */
export function createFileFinder({ folders, home = homedir(), log = console }) {
  const roots = folders.map((folder) => atHome(folder, home));

  return async function find(query) {
    const wanted = wordsOf(query);
    const deadline = Date.now() + LONGEST_MS;
    let best = 0;
    let matches = [];
    for (const root of roots) {
      for await (const path of filesIn(root, deadline, log)) {
        const shown = path.startsWith(home) ? `~${path.slice(home.length)}` : path;
        const name = relative(home, path).toLowerCase().normalize('NFC');
        const score = wanted.filter((word) => name.includes(word)).length;
        if (score < best || (wanted.length && !score)) continue;
        if (score > best) [best, matches] = [score, []];
        matches.push({ path, shown });
      }
    }
    const dated = await Promise.all(
      matches.map(async (match) => {
        // It may have been moved since.
        const about = await stat(match.path).catch(() => null);
        return about && { ...match, size: about.size, modified: about.mtime.toISOString() };
      }),
    );
    const newest = dated.filter(Boolean).sort((one, other) => other.modified.localeCompare(one.modified));
    return { files: newest.slice(0, MOST_FOUND), more: Math.max(0, newest.length - MOST_FOUND) };
  };
}

/** Reads a text document, from these folders only: the company folder and any the user adds to it. */
export function createDocumentReader({ folders, home = homedir() }) {
  return async function read(path) {
    if (!folders.length) throw new UserError(403, 'No company folder is set, so no document can be read.');
    // A link inside a folder may lead out of it.
    const [file, ...roots] = await Promise.all(
      [path, ...folders.map((folder) => atHome(folder, home))].map((place) => realpath(place).catch(() => '')),
    );
    if (!roots.some((root) => root && file.startsWith(root + sep))) {
      throw new UserError(403, 'Documents in this folder cannot be read. This one can only be uploaded.');
    }
    if (!READABLE.test(file)) throw new UserError(400, 'Only .md, .txt and .csv documents can be read.');
    if ((await stat(file)).size > MOST_BYTES) throw new UserError(400, 'That document is too long to read.');
    const text = await readFile(file, 'utf8');
    return { text: text.slice(0, MOST_CHARACTERS), more: text.length > MOST_CHARACTERS };
  };
}
