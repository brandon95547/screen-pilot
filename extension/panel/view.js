const byId = (id) => document.getElementById(id);

const COMPOSER = {
  ready: { label: 'What should I do?', send: 'Start' },
  finished: { label: 'What next?', send: 'Send' },
  answering: { label: 'Your answer', send: 'Answer' },
  working: { label: 'Working…', send: 'Send' },
};

/** The side panel's elements, and nothing about what the task is doing. */
export class View {
  #log = byId('log');
  #message = byId('message');

  constructor({ onSend, onStop, onNewTask }) {
    byId('composer').addEventListener('submit', (event) => {
      event.preventDefault();
      const text = this.#message.value.trim();
      if (!text || this.#message.disabled) return;
      this.#message.value = '';
      onSend(text);
    });
    this.#message.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      byId('composer').requestSubmit();
    });
    byId('stop').addEventListener('click', onStop);
    byId('new-task').addEventListener('click', onNewTask);
    this.show('ready');
  }

  /** `state` is a key of COMPOSER. */
  show(state) {
    const { label, send } = COMPOSER[state];
    byId('message-label').textContent = label;
    this.#message.placeholder = label;
    this.#message.disabled = state === 'working';
    byId('send').textContent = send;
    byId('send').disabled = state === 'working';
    byId('stop').hidden = state !== 'working' && state !== 'answering';
    byId('new-task').hidden = state !== 'finished';
    if (state !== 'working') this.#message.focus();
  }

  /** `kind` is user, agent, step or error. */
  add(kind, text) {
    byId('hint').hidden = true;
    const line = document.createElement('p');
    line.className = `log-${kind}`;
    line.textContent = text;
    this.#log.append(line);
    this.#log.scrollTop = this.#log.scrollHeight;
  }

  clear() {
    for (const line of [...this.#log.children]) if (line.id !== 'hint') line.remove();
    byId('hint').hidden = false;
  }

  /** Resolves to whether the user allowed it. Stopping the task counts as no. */
  async approve(what, where, signal) {
    byId('approval-what').textContent = `${what}?`;
    byId('approval-where').textContent = `On ${where}`;
    byId('approval').hidden = false;
    byId('decline').focus();
    const listeners = new AbortController();
    try {
      return await new Promise((resolve) => {
        const answer = (target, type, value) =>
          target.addEventListener(type, () => resolve(value), { signal: listeners.signal });
        answer(byId('allow'), 'click', true);
        answer(byId('decline'), 'click', false);
        answer(signal, 'abort', false);
      });
    } finally {
      listeners.abort();
      byId('approval').hidden = true;
    }
  }
}
