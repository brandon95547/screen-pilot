const COMMAND_TIMEOUT_MS = 15_000;

/** One tab, driven through Chrome's debugger: real mouse and keyboard input, and pictures of the page. */
export class Cdp {
  #attached = false;

  constructor(tabId) {
    this.target = { tabId };
  }

  async attach() {
    if (this.#attached) return;
    await chrome.debugger.attach(this.target, '1.3');
    this.#attached = true;
    await this.send('Page.enable');
    // The page behaves as if it has the focus, even while the user looks at another tab.
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }

  /** Called when Chrome has already dropped the connection. */
  lost() {
    this.#attached = false;
  }

  async detach() {
    if (!this.#attached) return;
    this.#attached = false;
    // The tab may have closed in the meantime; then there is nothing left to let go of.
    await chrome.debugger.detach(this.target).catch(() => {});
  }

  async send(method, params, timeoutMs = COMMAND_TIMEOUT_MS) {
    let timer;
    const timeout = new Promise((_resolve, reject) => {
      const message = 'The page did not respond. It may be showing a dialog box that the user has to close.';
      timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    });
    try {
      return await Promise.race([chrome.debugger.sendCommand(this.target, method, params), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
