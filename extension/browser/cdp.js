import { after } from '../shared/timers.js';
import { Uploads } from './uploads.js';

const COMMAND_TIMEOUT_MS = 15_000;

/** One tab, driven through Chrome's debugger: real mouse and keyboard input, and pictures of the page. */
export class Cdp {
  #attached = false;
  // Frames from another site run apart from the page, each with a session of its own.
  #frameSessions = new Map();
  #listeners = new Map();

  constructor(tabId) {
    this.target = { tabId };
    this.uploads = new Uploads(this);
  }

  async attach() {
    if (this.#attached) return;
    await chrome.debugger.attach(this.target, '1.3');
    this.#attached = true;
    chrome.debugger.onEvent.addListener(this.#onEvent);
    await this.send('Page.enable');
    await this.#watchFrames();
    // The page behaves as if it has the focus, even while the user looks at another tab.
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }

  /** Called when Chrome has already dropped the connection. */
  lost() {
    this.#attached = false;
    this.#frameSessions.clear();
    chrome.debugger.onEvent.removeListener(this.#onEvent);
  }

  /** Where to send commands for this frame, or undefined if it runs together with the page around it. */
  frameSession(frameId) {
    return this.#frameSessions.get(frameId);
  }

  #watchFrames(sessionId) {
    const filter = [{ type: 'iframe' }];
    const params = { autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter };
    return this.send('Target.setAutoAttach', params, { sessionId });
  }

  /** Calls `listener(params, sessionId)` for this event, from the page or a frame in it. */
  on(method, listener) {
    this.#listeners.set(method, listener);
  }

  #onEvent = ({ tabId, sessionId }, method, params) => {
    if (tabId !== this.target.tabId) return;
    this.#listeners.get(method)?.(params, sessionId);
    if (method === 'Target.attachedToTarget') {
      this.#frameSessions.set(params.targetInfo.targetId, params.sessionId);
      // For the frames inside it. It may be gone already, and then there are none.
      this.#watchFrames(params.sessionId).catch(() => {});
    } else if (method === 'Target.detachedFromTarget') {
      for (const [frameId, sessionId] of this.#frameSessions) {
        if (sessionId === params.sessionId) this.#frameSessions.delete(frameId);
      }
    }
  };

  async detach() {
    if (!this.#attached) return;
    this.lost();
    // The tab may have closed in the meantime; then there is nothing left to let go of.
    await chrome.debugger.detach(this.target).catch(() => {});
  }

  /** To the page and to every frame that runs apart from it. */
  async sendToAll(method, params) {
    await this.send(method, params);
    // A frame may go at any moment, and then it needs nothing.
    const frames = [...this.#frameSessions.values()];
    await Promise.all(frames.map((sessionId) => this.send(method, params, { sessionId }).catch(() => {})));
  }

  async send(method, params, { timeoutMs = COMMAND_TIMEOUT_MS, sessionId } = {}) {
    let cancel;
    const timeout = new Promise((_resolve, reject) => {
      const message = 'The page did not respond. It may be showing a dialog box that the user has to close.';
      cancel = after(timeoutMs, () => reject(new Error(message)));
    });
    try {
      return await Promise.race([chrome.debugger.sendCommand({ ...this.target, sessionId }, method, params), timeout]);
    } finally {
      cancel();
    }
  }
}
