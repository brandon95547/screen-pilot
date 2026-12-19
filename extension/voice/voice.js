import { toSpeech } from './to-speech.js';

const QUIET_LIMIT_MS = 60_000;
const PROBLEMS = {
  'not-allowed': 'Chrome is not allowed to use the microphone.',
  'service-not-allowed': 'Chrome is not allowed to use the microphone.',
  'audio-capture': 'No microphone was found.',
  network: 'Speech recognition could not be reached. Check the connection.',
};
// The end of an utterance in which nothing was heard, or one this class cut short.
const HARMLESS = new Set(['no-speech', 'aborted']);

/**
 * A spoken conversation, with Chrome's own speech recognition and voice. It takes turns: it never
 * listens while it speaks, so it cannot hear itself.
 */
export class Voice {
  #state = 'off';
  #recognition = null;
  // Chrome forgets to say that an utterance ended if nothing holds on to it.
  #utterances = new Set();
  #quietSince = 0;
  #busy = false;

  /**
   * `onState(state)`: off, listening or speaking. `onInterim(text)`: the words so far.
   * `onPhrase(text)`: what was said, after a pause. `onProblem(sentence)`: why it turned itself off.
   */
  constructor({ onState, onInterim, onPhrase, onProblem }) {
    Object.assign(this, { onState, onInterim, onPhrase, onProblem });
  }

  get on() {
    return this.#state !== 'off';
  }

  /** While a task runs, silence is expected, so it does not turn the voice off. */
  set busy(busy) {
    this.#busy = busy;
    this.#quietSince = Date.now();
  }

  start() {
    if (this.on) return;
    this.#quietSince = Date.now();
    this.#listen();
  }

  stop() {
    this.#hush();
    this.#utterances.clear();
    speechSynthesis.cancel();
    this.#enter('off');
  }

  /** Says it if the voice is on, then goes back to listening. */
  speak(text) {
    const words = toSpeech(text);
    if (!this.on || !words) return;
    this.#hush();
    this.#enter('speaking');
    const utterance = new SpeechSynthesisUtterance(words);
    utterance.lang = navigator.language;
    this.#utterances.add(utterance);
    utterance.onend = utterance.onerror = () => {
      const last = this.#utterances.delete(utterance) && this.#utterances.size === 0;
      if (!last || !this.on) return;
      this.#quietSince = Date.now();
      this.#listen();
    };
    speechSynthesis.speak(utterance);
  }

  #enter(state) {
    if (state === this.#state) return;
    this.#state = state;
    this.onState(state);
  }

  /** Stops listening and drops whatever was half heard. */
  #hush() {
    const recognition = this.#recognition;
    this.#recognition = null;
    recognition?.abort();
  }

  #fail(sentence) {
    this.stop();
    this.onProblem(sentence);
  }

  #listen() {
    const recognition = new webkitSpeechRecognition();
    this.#recognition = recognition;
    const current = () => this.#recognition === recognition;
    let phrase = '';

    recognition.lang = navigator.language;
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      if (!current()) return;
      this.#quietSince = Date.now();
      const heard = [...results].map(([best]) => best.transcript).join('');
      if ([...results].every((result) => result.isFinal)) phrase = heard.trim();
      this.onInterim(heard.trim());
    };
    recognition.onerror = ({ error }) => {
      if (current() && !HARMLESS.has(error)) this.#fail(PROBLEMS[error] ?? 'Speech recognition stopped working.');
    };
    // Chrome ends by itself at each pause.
    recognition.onend = () => {
      if (!current()) return;
      if (!phrase && !this.#busy && Date.now() - this.#quietSince > QUIET_LIMIT_MS) {
        this.#fail('Stopped listening after a minute of silence.');
        return;
      }
      this.#listen();
      if (phrase) this.onPhrase(phrase);
    };
    this.#enter('listening');
    recognition.start();
  }
}
