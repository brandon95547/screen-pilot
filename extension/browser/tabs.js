import { after } from '../shared/timers.js';
import { Cdp } from './cdp.js';

const LOAD_TIMEOUT_MS = 20_000;
const SETTLE_MS = 500;
// The most the server takes in one list.
const MOST_TABS = 100;

const isWebPage = (url) => /^https?:/.test(url ?? '');

/** Waits, and gives up at once if the signal stops it. */
export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const cancel = after(ms, resolve);
    const stop = () => {
      cancel();
      reject(signal.reason);
    };
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** The address the model asked for, or an error for anything that isn't a web page. */
export function webAddress(address) {
  const url = new URL(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(address) ? address : `https://${address}`);
  if (!isWebPage(url.href)) throw new Error('Only web pages can be opened.');
  return url.href;
}

/**
 * The tabs a task uses: those the user asked from, the ones it opens, and any other open tab it goes to.
 * It is told about the others only when it asks for the list.
 */
export class TaskTabs {
  #tabs = new Map();
  #opened = [];
  #current;

  /** `onStopped` runs when the user presses Cancel on Chrome's own debugging bar. */
  constructor(tab, { onStopped }) {
    this.onStopped = onStopped;
    this.follow(tab);
    chrome.tabs.onCreated.addListener(this.#onCreated);
    chrome.tabs.onRemoved.addListener(this.#onRemoved);
    chrome.debugger.onDetach.addListener(this.#onDetach);
  }

  /** Moves to the tab the user is asking from. The others stay open to the task. */
  follow(tab) {
    this.windowId = tab.windowId;
    this.#add(tab.id);
    this.#current = tab.id;
  }

  async close() {
    chrome.tabs.onCreated.removeListener(this.#onCreated);
    chrome.tabs.onRemoved.removeListener(this.#onRemoved);
    chrome.debugger.onDetach.removeListener(this.#onDetach);
    await Promise.all([...this.#tabs.values()].map((cdp) => cdp.detach()));
  }

  #add(id) {
    if (!this.#tabs.has(id)) this.#tabs.set(id, new Cdp(id));
  }

  #onCreated = (tab) => {
    if (!this.#tabs.has(tab.openerTabId) || this.#tabs.has(tab.id)) return;
    this.#add(tab.id);
    this.#opened.push(tab.id);
    if (tab.active) this.#current = tab.id;
  };

  #onRemoved = (id) => {
    this.#tabs.delete(id);
    if (this.#current === id) this.#current = [...this.#tabs.keys()].at(-1);
  };

  #onDetach = ({ tabId }, reason) => {
    this.#tabs.get(tabId)?.lost();
    if (this.#tabs.has(tabId) && reason === 'canceled_by_user') this.onStopped();
  };

  #find(tabId) {
    const id = tabId === undefined ? this.#current : Number(tabId);
    if (!this.#tabs.has(id)) throw new Error('That tab is not open, or this task may not use it.');
    return id;
  }

  async url(tabId) {
    return (await chrome.tabs.get(this.#find(tabId))).url;
  }

  /** The connection to a tab that shows a web page, once it has loaded. */
  async page(tabId) {
    const id = this.#find(tabId);
    if (!isWebPage(await this.url(tabId))) throw new Error('This tab has no web page open. Go to a website first.');
    const cdp = this.#tabs.get(id);
    await cdp.attach();
    return cdp;
  }

  /** Gives the page time to react, and to load if the last action took it somewhere. */
  async settle(tabId) {
    const id = this.#find(tabId);
    const deadline = Date.now() + LOAD_TIMEOUT_MS;
    await sleep(SETTLE_MS);
    while (this.#tabs.has(id) && (await chrome.tabs.get(id)).status === 'loading' && Date.now() < deadline) {
      await sleep(SETTLE_MS / 2);
    }
  }

  async navigate(tabId, address) {
    const id = this.#find(tabId);
    if (address === 'back') await chrome.tabs.goBack(id);
    else if (address === 'forward') await chrome.tabs.goForward(id);
    else if (address === 'reload') await chrome.tabs.reload(id);
    else await chrome.tabs.update(id, { url: webAddress(address) });
  }

  async open() {
    const tab = await chrome.tabs.create({ windowId: this.windowId, url: 'about:blank' });
    this.#add(tab.id);
    if (!this.#opened.includes(tab.id)) this.#opened.push(tab.id);
    this.#current = tab.id;
  }

  async switchTo(tabId) {
    if (!this.#tabs.has(Number(tabId))) {
      const tab = (await this.#others()).find(({ id }) => id === Number(tabId));
      if (tab) this.#add(tab.id);
    }
    const id = this.#find(tabId);
    const tab = await chrome.tabs.update(id, { active: true });
    this.follow(tab);
  }

  async closeTab(tabId) {
    const id = this.#find(tabId);
    await chrome.tabs.remove(id);
    this.#onRemoved(id);
  }

  async list() {
    const tabs = await Promise.all([...this.#tabs.keys()].map((id) => chrome.tabs.get(id)));
    return tabs.map((tab) => this.#describe(tab, tab.url || tab.pendingUrl));
  }

  /** Its own tabs and the user's other open ones, those by name and site only. */
  async listAll() {
    const others = (await this.#others()).map((tab) => this.#describe(tab, new URL(tab.url).origin));
    return [...(await this.list()), ...others].slice(0, MOST_TABS);
  }

  /** The user's other open web pages. Chrome leaves out private windows. */
  async #others() {
    const tabs = await chrome.tabs.query({ windowType: 'normal' });
    return tabs.filter((tab) => isWebPage(tab.url) && !this.#tabs.has(tab.id));
  }

  #describe(tab, url) {
    return {
      id: String(tab.id),
      title: plain(tab.title, 200),
      url: plain(url, 2000),
      active: tab.id === this.#current,
    };
  }

  /** The tabs opened since this was last asked. */
  takeOpened() {
    return this.#opened.splice(0).map(String);
  }
}

/** Titles and addresses are written by the page, so they are cut short and lose their control characters. */
const plain = (text, length) => (text ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').slice(0, length);
