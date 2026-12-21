import { floatingWindow, followBrowser } from '../window.js';

const FULL = { width: 380, height: 560 };
const SHRUNK = { width: 380, height: 60 };

// What Chrome draws around the page: the title, and sometimes a strip with a message.
const frameOf = (shown) => shown.outerHeight - shown.innerHeight;

/**
 * Where the app is: in the window the icon opened, or floating on top of everything, and either way a
 * small bar or full size. Chrome lets only a click in a page with a window open a floating one, so the
 * first press on anything does it. That window stays, minimized, and the app keeps running in it while
 * its elements are in the floating one.
 */
export class Place {
  #floating = null;
  #moving = false;
  #shrunk = true;

  /** `onShrunk(shrunk)`: whether it is the small bar. */
  constructor({ shell, away, onShrunk }) {
    Object.assign(this, { shell, away, onShrunk });
    followBrowser();
    // After the pressed button's own listener, so it floats at the size that asked for.
    shell.addEventListener('click', () => this.#float());
    this.#fit();
  }

  /** Makes it a small bar, or full size again. */
  toggleShrunk() {
    this.#shrunk = !this.#shrunk;
    this.#fit();
  }

  get #size() {
    return this.#shrunk ? SHRUNK : FULL;
  }

  #fit() {
    const shown = this.#floating ?? window;
    const { width, height } = this.#size;
    shown.resizeTo(width, height + frameOf(shown));
    this.onShrunk(this.#shrunk);
  }

  /**
   * While a task runs, Chrome says so in a strip inside every window, which would cover the bar. The
   * page itself may only resize after a press, so this goes through Chrome.
   */
  async #makeRoom() {
    const floating = this.#floating;
    if (!floating || !this.#shrunk || floating.innerHeight === SHRUNK.height) return;
    const shown = await floatingWindow();
    if (shown) await chrome.windows.update(shown.id, { height: SHRUNK.height + frameOf(floating) });
  }

  async #float() {
    if (this.#floating || this.#moving) return;
    this.#moving = true;
    try {
      // Chrome would otherwise bring back the last size, which may have been the other one.
      const options = { ...this.#size, preferInitialWindowPlacement: true };
      this.#moveTo(await documentPictureInPicture.requestWindow(options));
      await this.#setWindow({ state: 'minimized' });
    } catch (error) {
      // It works in the window too, and the next press tries again.
      console.warn(error);
    } finally {
      this.#moving = false;
    }
  }

  #moveTo(floating) {
    this.#floating = floating;
    const page = floating.document;
    page.documentElement.lang = document.documentElement.lang;
    page.title = document.title;
    for (const { href } of document.querySelectorAll('link[rel="stylesheet"]')) {
      page.head.append(Object.assign(page.createElement('link'), { rel: 'stylesheet', href }));
    }
    const focused = document.activeElement;
    page.body.append(this.shell);
    // Moving an element takes the focus off it.
    if (this.shell.contains(focused)) focused.focus();
    this.away.hidden = false;
    floating.addEventListener('resize', () => this.#makeRoom());
    this.#makeRoom();
    floating.addEventListener('pagehide', () => this.#return(), { once: true });
  }

  async #return() {
    this.#floating = null;
    document.body.prepend(this.shell);
    this.away.hidden = true;
    await this.#setWindow({ state: 'normal', focused: true });
    this.#fit();
  }

  async #setWindow(change) {
    const { id } = await chrome.windows.getCurrent();
    await chrome.windows.update(id, change);
  }
}
