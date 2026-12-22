import { toPage, pictureSize } from '../browser/geometry.js';
import * as input from '../browser/input.js';
import { describeTarget, pageWhilePlaying } from '../browser/inspect.js';
import { parseKeys } from '../browser/keys.js';
import { screenshot, viewportOf, zoom } from '../browser/screen.js';
import { sleep } from '../browser/tabs.js';
import { describeList } from './describe.js';
import { refusePressing, refuseTyping } from './policy.js';
import { Repeats, StuckError } from './repeats.js';

// Nothing on the page moves after these, so there is nothing to wait for.
const STILL = new Set([
  'screenshot',
  'zoom',
  'ask_user',
  'find_files',
  'read_document',
  'log_work',
  'mark_published',
  'add_note',
  'write_page',
  'search_web',
  'read_web_page',
  'new_tab',
  'list_tabs',
  'switch_tab',
  'close_tab',
]);

// These don't touch the browser, so a new picture would show nothing new and still be paid for.
const UNSEEN = new Set([
  'read_document',
  'log_work',
  'mark_published',
  'add_note',
  'write_page',
  'search_web',
  'read_web_page',
]);

// What can make a page ask for a file.
const PRESSES = new Set(['click', 'key']);

const WANTS_FILE =
  'The page is asking for a file now. Give it one with attach_files. No file window opens, so do not look for one.';

const DISABLED =
  'This control is disabled, so clicking it does nothing. Look for what the page needs first, such as a box to tick or an item to select. If you cannot find it, tell the user.';

const MISSED = 'There is no button, link or field at that point, so the click may have done nothing.';
const NEAR_MISS = 'That point was just beside a small button, so the button itself was clicked.';

/** Carries out the model's actions, one at a time, in a task's tabs. */
export class Executor {
  /** The kind of picture the model takes. Until the server says, any kind will do. */
  imageType = 'image/jpeg';

  #repeats = new Repeats();

  /** `user.approve(what, where)` and `user.ask(question)` wait for the person; `user.saw(action)` logs. */
  constructor({ tabs, files, company, web, user, mac, signal }) {
    Object.assign(this, { tabs, files, company, web, user, mac, signal });
  }

  /** One result per action, in order. The first failure skips the rest, since they usually depended on it. */
  async run(actions) {
    const results = [];
    for (const action of actions) {
      this.signal.throwIfAborted();
      const failed = results.some((result) => result.status !== 'ok');
      results.push(failed ? { id: action.id, status: 'skipped' } : await this.#attempt(action));
    }
    if (actions.every((action) => UNSEEN.has(action.type))) return results;
    await this.#showOutcome(results);
    await this.#remember(results.findLast((result) => result.image)?.image);
    return results;
  }

  /** What a new message starts from. */
  async begin() {
    const view = await this.view();
    this.#repeats.reset();
    await this.#remember(view.image);
    return view;
  }

  /** For noticing when the same step is tried again and nothing has changed. */
  async #remember(image) {
    // The page may be gone or still loading; then the picture has to do.
    const holds =
      image &&
      (await this.tabs
        .page()
        .then(pageWhilePlaying)
        .catch(() => null));
    await this.#repeats.saw(image, holds);
  }

  /** The current tab as the model should see it: the tabs, and a picture if it shows a web page. */
  async view() {
    const tabs = await this.tabs.list();
    if (!/^https?:/.test((await this.tabs.url()) ?? '')) return { tabs };
    return { tabs, image: await screenshot(await this.tabs.page(), this.imageType) };
  }

  async #attempt(action) {
    this.user.saw(action);
    try {
      this.#refuse(this.#repeats.check(action));
      const outcome = PRESSES.has(action.type) ? await this.#press(action) : await this.#perform(action);
      if (!STILL.has(action.type) && !PRESSES.has(action.type)) {
        await this.tabs.settle(action.type === 'navigate' ? action.tabId : undefined);
      }
      const context = { tabs: await this.tabs.list(), openedTabIds: this.tabs.takeOpened() };
      return { id: action.id, status: 'ok', ...context, ...outcome };
    } catch (error) {
      this.signal.throwIfAborted();
      if (error instanceof StuckError) throw error;
      return { id: action.id, status: 'error', text: error.message };
    }
  }

  /** A press, and whether the page asks for a file because of it. */
  async #press(action) {
    const { uploads } = await this.tabs.page(action.tabId);
    await uploads.watch(true);
    try {
      const outcome = await this.#perform(action);
      await this.tabs.settle();
      return uploads.asked ? { text: WANTS_FILE } : outcome;
    } finally {
      // The press may have closed the tab, and then there is nothing to turn off.
      await uploads.watch(false).catch(() => {});
    }
  }

  /** Adds a fresh picture to the last action tried, so the model sees how things stand without asking. */
  async #showOutcome(results) {
    const last = results.findLast((result) => result.status !== 'skipped');
    if (last.image) return;
    try {
      last.image = (await this.view()).image;
    } catch (error) {
      this.signal.throwIfAborted();
      last.text = `${last.text ?? 'Done.'} No screenshot could be taken: ${error.message}`;
    }
  }

  async #perform(action) {
    if (action.confirm) await this.#confirm(action);
    switch (action.type) {
      case 'invalid':
        throw new Error(action.message);
      case 'ask_user':
        return { text: `The user answered: ${await this.user.ask(action.question)}` };
      case 'wait':
        await sleep(action.seconds * 1000, this.signal);
        return {};
      case 'navigate':
        await this.tabs.navigate(action.tabId, action.url);
        return {};
      case 'find_files':
        return { text: await this.files.find(action.words) };
      case 'read_document':
        return { text: await this.files.read(action.file) };
      case 'log_work':
        await this.company.log(action.entry);
        return { text: 'Added to the work log.' };
      case 'mark_published': {
        const { videos, platform, status, reason, posts } = action;
        const { added } = await this.company.markPublished({ videos, platform, status, reason, posts });
        return { text: added.length ? `Marked. New in the list: ${added.join('; ')}.` : 'Marked.' };
      }
      case 'add_note': {
        const [path] = this.files.pathsOf([action.file]);
        await this.company.addNote(path, action.entry);
        return { text: 'Added to the notes.' };
      }
      case 'write_page': {
        const [path] = this.files.pathsOf([action.file]);
        await this.company.writePage(path, action.name, action.text);
        return { text: `Saved ${action.name}.` };
      }
      case 'search_web':
        return { text: (await this.web.search(action.query)).text };
      case 'read_web_page':
        return { text: (await this.web.read(action.url)).text };
      case 'new_tab':
        await this.tabs.open();
        return {};
      case 'list_tabs':
        return { tabs: await this.tabs.listAll() };
      case 'switch_tab':
        await this.tabs.switchTo(action.tabId);
        return {};
      case 'close_tab':
        await this.tabs.closeTab(action.tabId);
        return {};
      default:
        return this.#performOnPage(action, await this.tabs.page(action.tabId));
    }
  }

  async #performOnPage(action, page) {
    switch (action.type) {
      case 'screenshot':
        return { text: 'The page now.', image: await screenshot(page, this.imageType) };
      case 'zoom':
        return { text: 'That area, enlarged.', image: await zoom(page, action, this.imageType) };
      case 'hover':
        await input.hover(page, await this.#point(page, action));
        return {};
      case 'click': {
        let point = await this.#point(page, action);
        let target = await describeTarget(page, point);
        const { near } = target;
        if (near && action.button === 'left') {
          point = { x: point.x + near.x, y: point.y + near.y };
          target = await describeTarget(page, point);
        }
        this.#refuse(refusePressing(target.kind));
        if (target.kind === 'list' && action.button === 'left') return { text: describeList(await target.options()) };
        await input.click(page, point, action);
        if (target.kind === 'disabled') throw new Error(DISABLED);
        if (target.kind === 'nothing') return { text: MISSED };
        return near && action.button === 'left' ? { text: NEAR_MISS } : {};
      }
      case 'attach_files':
        await page.uploads.give(this.files.pathsOf(action.files));
        return {};
      case 'drag':
        await input.drag(page, await this.#point(page, action.from), await this.#point(page, action.to));
        return {};
      case 'scroll':
        await input.scroll(page, await this.#point(page, action), action);
        return {};
      case 'type':
        return this.#type(page, action.text);
      case 'key':
        return this.#pressKeys(action, page);
      default:
        throw new Error(`${action.type} is not available here.`);
    }
  }

  async #pressKeys(action, page) {
    const presses = parseKeys(action.keys, { mac: this.mac });
    for (let round = 0; round < action.repeat; round += 1) {
      for (const press of presses) {
        this.signal.throwIfAborted();
        this.#refuse(refusePressing((await describeTarget(page)).kind));
        await input.press(page, press);
      }
    }
    return {};
  }

  async #point(page, point) {
    const viewport = await viewportOf(page);
    return toPage(point, pictureSize(viewport.width, viewport.height), viewport);
  }

  async #type(page, text) {
    const target = await describeTarget(page);
    this.#refuse(refuseTyping(target.kind));
    if (target.kind !== 'list') await input.type(page, text);
    else if (!(await target.choose(text))) throw new Error(`The drop-down list has no option “${text}”.`);
    return {};
  }

  #refuse(reason) {
    if (reason) throw new Error(reason);
  }

  /** Waits for the user when the model's provider wants their OK for a step (`action.confirm`). */
  async #confirm(action) {
    const { hostname } = new URL(await this.tabs.url(action.tabId));
    const allowed = await this.user.approve(`Do this step (${action.confirm})`, hostname);
    if (!allowed) throw new Error('The user declined this step.');
  }
}
