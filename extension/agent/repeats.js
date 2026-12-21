// Doing the same thing from the same picture twice and ending up there again means it does not work.
const MOST_TRIES = 2;
const MOST_WARNINGS = 3;
// Waiting and looking again is what it should do when it is stuck.
const HARMLESS = new Set([
  'wait',
  'screenshot',
  'zoom',
  'ask_user',
  'find_files',
  'read_document',
  'search_web',
  'read_web_page',
  'list_tabs',
  'invalid',
]);
// Two clicks this close, in pixels, are the same click.
const NEAR = 12;

const WARNING =
  'Not done: you have done exactly this before, and the page came back the same. Do not repeat it. Find out what is in the way, try another way, or tell the user what is stopping you.';

// The first three differ each time without making it another action. Positions are compared by distance.
const BESIDE_THE_POINT = new Set(['id', 'note', 'confirm', 'x', 'y']);

const signature = (action) => JSON.stringify(Object.entries(action).filter(([key]) => !BESIDE_THE_POINT.has(key)));

const isNear = (one, other) =>
  one.x === undefined || (Math.abs(one.x - other.x) <= NEAR && Math.abs(one.y - other.y) <= NEAR);

async function fingerprint(seen) {
  if (!seen) return 'none';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seen));
  return new Uint8Array(digest).join();
}

/** Notices when a task goes in circles: a dead button clicked again and again, or two tabs back and forth. */
export class Repeats {
  #tries = [];
  #warnings = 0;
  #picture = 'none';
  #turn = 0;

  /** The user has said something new, so everything may be tried again. */
  reset() {
    this.#tries = [];
    this.#warnings = 0;
  }

  /**
   * The picture the model decides its next actions from. While a video plays no two are the same, and then `holds`,
   * what the page holds, tells whether it changed.
   */
  async saw(image, holds = null) {
    this.#picture = await fingerprint(holds ?? image?.data);
    this.#turn += 1;
  }

  /** Why this action should not be done once more, or null. It ends the task when it is not listened to. */
  check(action) {
    if (HARMLESS.has(action.type)) return null;
    const what = `${this.#picture} ${signature(action)}`;
    let tried = this.#tries.find((earlier) => earlier.what === what && isNear(action, earlier));
    if (!tried) this.#tries.push((tried = { what, x: action.x, y: action.y, count: 0, turn: null }));
    // Several in one turn, such as pressing Tab three times, are one try.
    if (tried.turn === this.#turn) return null;
    tried.turn = this.#turn;
    tried.count += 1;
    if (tried.count <= MOST_TRIES) return null;
    this.#warnings += 1;
    if (this.#warnings < MOST_WARNINGS) return WARNING;
    throw new StuckError('I kept trying the same step and it did not work, so I stopped.');
  }
}

/** Ends the task, where any other failed action is only reported to the model. */
export class StuckError extends Error {}
