import { TaskTabs } from '../browser/tabs.js';
import { endSession, sendTurn, startSession } from './api.js';
import { Executor } from './executor.js';

/** One conversation with the model: the first request, and any the user adds once it has finished. */
export class Task {
  #abort = new AbortController();
  #sessionId;

  /** `user` is how the task reaches the person: say, saw, approve, ask. */
  constructor({ tab, mac, user }) {
    this.user = user;
    this.mac = mac;
    this.tabs = new TaskTabs(tab, { onStopped: () => this.stop() });
    this.executor = new Executor({ tabs: this.tabs, user, mac, signal: this.#abort.signal });
  }

  get stopped() {
    return this.#abort.signal.aborted;
  }

  get signal() {
    return this.#abort.signal;
  }

  /** Does what was asked in the tab it was asked from. Resolves once the model has finished. */
  async request(message, tab) {
    this.tabs.follow(tab);
    let reply = await this.#send(message);
    for (;;) {
      this.signal.throwIfAborted();
      if (reply.text) this.user.say(reply.text);
      if (reply.done) return;
      const results = await this.executor.run(reply.actions);
      this.signal.throwIfAborted();
      reply = await sendTurn(this.#sessionId, { results }, this.signal);
    }
  }

  async #send(message) {
    const view = await this.executor.view();
    if (this.#sessionId) return sendTurn(this.#sessionId, { message, ...view }, this.signal);
    const platform = this.mac ? 'mac' : 'other';
    const reply = await startSession({ task: message, platform, ...view }, this.signal);
    this.#sessionId = reply.id;
    this.executor.imageType = reply.imageType;
    return reply;
  }

  stop() {
    this.#abort.abort();
  }

  /** Lets go of the tabs, which also takes down Chrome's debugging bar. */
  async close() {
    this.stop();
    await this.tabs.close();
    // The server forgets old sessions by itself, so a failure here costs nothing.
    if (this.#sessionId) await endSession(this.#sessionId).catch(() => {});
  }
}
