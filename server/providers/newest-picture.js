import { toActions, toOutcome } from './grid-actions.js';
import { describeTabs, instructions, shortAddress } from './instructions.js';

const MEMORY =
  '- You see only the newest screenshot. Before you leave a page, write down what you will need from it: the words you write stay with you, earlier pictures do not.';

/**
 * A conversation in which only the newest picture is ever sent. Every picture in the history would be
 * paid for again at each step. `wire` is how one model family puts it on the wire:
 *
 * - `imageType`, the kind of picture it takes
 * - `toMessage(text)` and `toAnswer(call, answer)`, entries for the history
 * - `withImage(entry, image)`, the same entry with the picture in it
 * - `ask(system, history)`, its reply: `entries` to keep, `text`, and the `calls` it made. An empty list ends the task
 */
export class NewestPictureConversation {
  #wire;
  #system;
  #history = [];
  #calls = [];
  #url = '';
  #tabs = '';
  #picture = { width: 0, height: 0 };

  constructor(wire, { platform }) {
    this.#wire = wire;
    this.#system = `${instructions(platform)}\n${MEMORY}`;
    this.imageType = wire.imageType;
  }

  async send(input) {
    const page = this.#page(input.tabs ?? input.results?.findLast((result) => result.tabs)?.tabs);
    const image = input.image ?? input.results?.findLast((result) => result.image)?.image;
    if (image) this.#picture = { width: image.width, height: image.height };

    const asked = input.results
      ? this.#answer(input.results, page)
      : [this.#wire.toMessage(`${input.message}\n\n${JSON.stringify(page)}`)];
    const shown = image ? asked.with(-1, this.#wire.withImage(asked.at(-1), image)) : asked;
    const { entries, text, calls } = await this.#wire.ask(this.#system, [...this.#history, ...shown]);

    this.#history.push(...asked, ...entries);
    this.#calls = calls.map((call) => ({ call, actions: toActions(call, this.#picture) }));
    if (!calls.length) return { text: text || 'Done.', actions: [], done: true };
    return { text, actions: this.#calls.flatMap(({ actions }) => actions), done: false };
  }

  /** The current address, and the tabs when they have changed. */
  #page(tabs) {
    const before = this.#tabs;
    if (tabs) {
      this.#url = shortAddress(tabs.find((tab) => tab.active)?.url ?? '');
      this.#tabs = describeTabs(tabs);
    }
    return { url: this.#url, ...(this.#tabs !== before && { tabs: this.#tabs }) };
  }

  #answer(results, page) {
    let next = 0;
    return this.#calls.map(({ call, actions }, index) => {
      const own = results.slice(next, (next += actions.length));
      const last = index === this.#calls.length - 1;
      const listed = call.name === 'list_tabs' && own[0].tabs && { tabs: describeTabs(own[0].tabs) };
      return this.#wire.toAnswer(call, { ...(last ? page : { url: this.#url }), ...listed, ...toOutcome(own) });
    });
  }
}
