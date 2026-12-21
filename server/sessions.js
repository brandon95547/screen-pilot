import { randomUUID } from 'node:crypto';
import { UserError } from './errors.js';

const MAX_SESSIONS = 10;

/**
 * Holds the running conversations in memory. A provider's conversation has one method,
 * `send({ task | message | results, ... })`, which resolves to `{ text, actions, done }`,
 * and `imageType`, the kind of picture the model takes.
 */
export class Sessions {
  #sessions = new Map();

  constructor({ startConversation }) {
    this.startConversation = startConversation;
  }

  async start(request) {
    const session = { conversation: this.startConversation(request), awaiting: null, busy: false };
    const reply = await this.#advance(session, { message: request.task, image: request.image, tabs: request.tabs });
    const id = randomUUID();
    this.#sessions.set(id, session);
    if (this.#sessions.size > MAX_SESSIONS) this.#sessions.delete(this.#sessions.keys().next().value);
    return { id, imageType: session.conversation.imageType, ...reply };
  }

  async continue(id, input) {
    const session = this.#sessions.get(id);
    if (!session) throw new UserError(404, 'That task is no longer running. Start a new one.');
    if (session.busy) throw new UserError(409, 'The last step is still being worked out.');
    this.#checkAnswers(session, input);
    return this.#advance(session, input);
  }

  end(id) {
    this.#sessions.delete(id);
  }

  /** Every action gets exactly one result, and a new message waits until the actions are answered. */
  #checkAnswers(session, input) {
    const given = (input.results ?? []).map((result) => result.id);
    const expected = session.awaiting ?? [];
    const matches = given.length === expected.length && expected.every((id, index) => id === given[index]);
    if (!matches) throw new UserError(409, 'The results do not match the actions that were asked for.');
  }

  async #advance(session, input) {
    session.busy = true;
    try {
      const reply = await session.conversation.send(input);
      session.awaiting = reply.done ? null : reply.actions.map((action) => action.id);
      return reply;
    } finally {
      session.busy = false;
    }
  }
}
