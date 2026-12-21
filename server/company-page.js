import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

// No file yet is an empty page. Any other failure must not be mistaken for one, or the page would be written over.
export const pageText = (file) =>
  readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });

export async function savePage(file, text) {
  await mkdir(dirname(file), { recursive: true });
  // Whole or not at all: a crash halfway must not cost the user their page.
  await writeFile(`${file}.new`, text);
  await rename(`${file}.new`, file);
}

/** One line, whatever it was given, so it can't pass for a heading or for a second entry. */
export const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

/** Runs a job only after the one before it: two at once would each read the old page, and one change would be lost. */
export function oneAtATime(job) {
  let last = Promise.resolve();
  return (...input) => {
    const done = last.then(() => job(...input));
    last = done.catch(() => {});
    return done;
  };
}
