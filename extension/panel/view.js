// Found once, since they move to another document while the panel floats.
const elements = new Map([...document.querySelectorAll('[id]')].map((element) => [element.id, element]));
const byId = (id) => elements.get(id);

const COMPOSER = {
  ready: { label: 'What should I do?', send: 'Start' },
  finished: { label: 'What next?', send: 'Send' },
  answering: { label: 'Your answer', send: 'Answer' },
  working: { label: 'Working…', send: 'Send' },
};

const VOICE = { off: 'Talk', listening: 'Listening. Press to turn off.', speaking: 'Speaking. Press to turn off.' };

/** The panel's elements, and nothing about what the task is doing. */
export class View {
  #log = byId('log');
  #message = byId('message');
  // What was written by hand, which spoken words are added to.
  #typed = '';

  constructor({ onSend, onStop, onNewTask, onVoice, onShrink }) {
    byId('composer').addEventListener('submit', (event) => {
      event.preventDefault();
      const text = this.#message.value.trim();
      if (!text || this.#message.disabled) return;
      this.#message.value = this.#typed = '';
      onSend(text);
    });
    this.#message.addEventListener('input', () => (this.#typed = this.#message.value));
    this.#message.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      byId('composer').requestSubmit();
    });
    byId('stop').addEventListener('click', onStop);
    byId('new-task').addEventListener('click', onNewTask);
    byId('voice').addEventListener('click', onVoice);
    byId('shrink').addEventListener('click', onShrink);
    this.show('ready');
  }

  /** What moves when the panel floats, and what is left behind in its place. */
  get parts() {
    return { shell: byId('shell'), away: byId('away') };
  }

  /** Shrunk, it is a bar with the voice, the latest line and Stop. */
  showShrunk(shrunk) {
    byId('shell').classList.toggle('shell-shrunk', shrunk);
    const button = byId('shrink');
    button.setAttribute('aria-expanded', String(!shrunk));
    button.title = shrunk ? 'Expand' : 'Shrink';
    button.setAttribute('aria-label', button.title);
  }

  /** Puts spoken words in the message box as they are heard. */
  draft(text) {
    if (!this.#message.disabled) this.#message.value = [this.#typed, text].filter(Boolean).join(' ');
  }

  /** Sends what is in the message box, as the button does. */
  send() {
    byId('composer').requestSubmit();
  }

  /** `state` is a key of VOICE. */
  showVoice(state) {
    const button = byId('voice');
    button.dataset.state = state;
    button.setAttribute('aria-pressed', String(state !== 'off'));
    button.setAttribute('aria-label', VOICE[state]);
    button.title = VOICE[state];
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
    if (state === 'ready') byId('now').textContent = 'Ready';
    if (state !== 'working') this.#message.focus();
  }

  /** `kind` is user, agent, step or error. */
  add(kind, text) {
    byId('hint').hidden = true;
    const line = document.createElement('p');
    line.className = `log-${kind}`;
    line.textContent = text;
    this.#log.append(line);
    byId('now').textContent = text;
    this.#log.scrollTop = this.#log.scrollHeight;
  }

  clear() {
    for (const line of [...this.#log.children]) if (line.id !== 'hint') line.remove();
    byId('hint').hidden = false;
  }

  /** Resolves to whether the user allowed it. Stopping the task counts as no. */
  async approve(what, where, signal) {
    byId('approval-what').textContent = `${what}?`;
    byId('approval-what').title = `${what}?`;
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
