import { toPage, pictureSize } from '../browser/geometry.js';
import * as input from '../browser/input.js';
import { describeTarget } from '../browser/inspect.js';
import { isPress, isSubmit, parseKeys } from '../browser/keys.js';
import { screenshot, viewportOf, zoom } from '../browser/screen.js';
import { sleep } from '../browser/tabs.js';
import { ASK, REFUSE, reviewClick, reviewEnter, reviewTyping } from './policy.js';

// Nothing on the page moves after these, so there is nothing to wait for.
const STILL = new Set(['screenshot', 'zoom', 'ask_user', 'new_tab', 'list_tabs', 'switch_tab', 'close_tab']);
// These look at what they are about to touch before they ask the user.
const REVIEWED = new Set(['click', 'type', 'key']);

/** Carries out the model's actions, one at a time, in a task's tabs. */
export class Executor {
  /** The kind of picture the model takes. Until the server says, any kind will do. */
  imageType = 'image/jpeg';

  /** `user.approve(what, where)` and `user.ask(question)` wait for the person; `user.saw(action)` logs. */
  constructor({ tabs, user, mac, signal }) {
    Object.assign(this, { tabs, user, mac, signal });
  }

  /** One result per action, in order. The first failure skips the rest, since they usually depended on it. */
  async run(actions) {
    const results = [];
    for (const action of actions) {
      this.signal.throwIfAborted();
      const failed = results.some((result) => result.status !== 'ok');
      results.push(failed ? { id: action.id, status: 'skipped' } : await this.#attempt(action));
    }
    await this.#showOutcome(results);
    return results;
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
      const outcome = await this.#perform(action);
      if (!STILL.has(action.type)) await this.tabs.settle(action.type === 'navigate' ? action.tabId : undefined);
      const context = { tabs: await this.tabs.list(), openedTabIds: this.tabs.takeOpened() };
      return { id: action.id, status: 'ok', ...context, ...outcome };
    } catch (error) {
      this.signal.throwIfAborted();
      return { id: action.id, status: 'error', text: error.message };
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
    if (!REVIEWED.has(action.type)) await this.#allow(action);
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
      case 'new_tab':
        await this.tabs.open();
        return {};
      case 'list_tabs':
        return {};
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
        const point = await this.#point(page, action);
        await this.#allowClick(action, page, point);
        await input.click(page, point, action);
        return {};
      }
      case 'drag':
        await input.drag(page, await this.#point(page, action.from), await this.#point(page, action.to));
        return {};
      case 'scroll':
        await input.scroll(page, await this.#point(page, action), action);
        return {};
      case 'type':
        await this.#allow(action, reviewTyping(await describeTarget(page)));
        await input.type(page, action.text);
        return {};
      case 'key':
        return this.#pressKeys(action, page);
      default:
        throw new Error(`${action.type} is not available here.`);
    }
  }

  async #pressKeys(action, page) {
    const presses = parseKeys(action.keys, { mac: this.mac });
    const reviewerOf = (press) => (isSubmit(press) ? reviewEnter : isPress(press) ? reviewClick : null);
    if (!presses.some(reviewerOf)) await this.#allow(action);
    for (let round = 0; round < action.repeat; round += 1) {
      for (const press of presses) {
        this.signal.throwIfAborted();
        const review = reviewerOf(press);
        if (review) await this.#allow(action, review(await describeTarget(page)));
        await input.press(page, press);
      }
    }
    return {};
  }

  async #point(page, point) {
    const viewport = await viewportOf(page);
    return toPage(point, pictureSize(viewport.width, viewport.height), viewport);
  }

  async #allowClick(action, page, point) {
    const target = await describeTarget(page, point);
    const asked = await this.#allow(action, action.button === 'left' ? reviewClick(target) : null);
    if (!asked) return;
    // The page may have moved while the user was deciding; what they allowed must still be there.
    const now = await describeTarget(page, point);
    if (now.kind !== target.kind || now.label !== target.label) throw new Error('The page changed. Look again first.');
  }

  /** Waits for the user when our own rules say so, or the model's do (`action.confirm`). True if it had to ask. */
  async #allow(action, review) {
    const asks = review ?? (action.confirm && { verdict: ASK, what: `Do this step (${action.confirm})` });
    if (!asks) return false;
    if (asks.verdict === REFUSE) throw new Error(asks.what);
    const { hostname } = new URL(await this.tabs.url(action.tabId));
    if (!(await this.user.approve(asks.what, hostname))) throw new Error('The user declined this step.');
    return true;
  }
}
