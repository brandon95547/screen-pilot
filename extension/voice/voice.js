import { after } from '../shared/timers.js';
import { isHush, isStop, mentionsHush, toSpeech } from './to-speech.js';

const QUIET_LIMIT_MS = 60_000;
// Long enough to think in the middle of a sentence. Chrome's own idea of a pause is far shorter.
const PAUSE_MS = 2_000;
const PROBLEMS = {
  'not-allowed': 'Chrome is not allowed to use the microphone.',
  'service-not-allowed': 'Chrome is not allowed to use the microphone.',
  'audio-capture': 'No microphone was found.',
  network: 'Speech recognition could not be reached. Check the connection.',
};
// The end of an utterance in which nothing was heard, or one this class cut short.
const HARMLESS = new Set(['no-speech', 'aborted']);

/**
 * A spoken conversation, with Chrome's own speech recognition and voice. It takes turns: while it
 * speaks it may hear itself, so it only listens for being told to stop talking.
 */
export class Voice {
  #state = 'off';
  #recognition = null;
  // Chrome forgets to say that an utterance ended if nothing holds on to it.
  #utterances = new Set();
  #quietSince = 0;
  #busy = false;
  // Cancels the wait for more, while something was said and may go on.
  #pause = null;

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
    // Sent by hand before the pause was over, so it must not be sent again.
    if (busy && this.#pause) this.#takeTurn();
  }

  start() {
    if (this.on) return;
    this.#quietSince = Date.now();
    this.#listen();
  }

  stop() {
    this.#hush();
    this.#silence();
    this.#enter('off');
  }

  /** Says it if the voice is on, then goes back to listening. "Stop talking" cuts it short. */
  speak(text) {
    const words = toSpeech(text);
    if (!this.on || !words) return;
    if (this.#state !== 'speaking') {
      this.#hush();
      this.#enter('speaking');
      this.#listenForHush();
    }
    const utterance = new SpeechSynthesisUtterance(words);
    utterance.lang = navigator.language;
    this.#utterances.add(utterance);
    utterance.onend = utterance.onerror = () => {
      const last = this.#utterances.delete(utterance) && this.#utterances.size === 0;
      if (last && this.on) this.#takeTurn();
    };
    speechSynthesis.speak(utterance);
  }

  /** Drops what is being said and what was still to be said. */
  #silence() {
    this.#utterances.clear();
    speechSynthesis.cancel();
  }

  /** The user's turn, once everything has been said or cut short. */
  #takeTurn() {
    this.#hush();
    this.#quietSince = Date.now();
    this.#listen();
  }

  #enter(state) {
    if (state === this.#state) return;
    this.#state = state;
    this.onState(state);
  }

  /** Stops listening and drops whatever was half heard. */
  #hush() {
    this.#endPause();
    const recognition = this.#recognition;
    this.#recognition = null;
    recognition?.abort();
  }

  #endPause() {
    this.#pause?.();
    this.#pause = null;
  }

  #fail(sentence) {
    this.stop();
    this.onProblem(sentence);
  }

  /** One run of Chrome's recognizer. It ends by itself at a pause, or after a while if it is `continuous`. */
  #recognize({ continuous = false, onHeard, onEnd }) {
    const recognition = new webkitSpeechRecognition();
    this.#recognition = recognition;
    const current = () => this.#recognition === recognition;

    recognition.lang = navigator.language;
    recognition.interimResults = true;
    recognition.continuous = continuous;
    recognition.onresult = ({ results }) => {
      if (!current()) return;
      const heard = [...results].map(([best]) => best.transcript).join('');
      onHeard(
        heard.trim(),
        [...results].every((result) => result.isFinal),
      );
    };
    recognition.onerror = ({ error }) => {
      if (current() && !HARMLESS.has(error)) this.#fail(PROBLEMS[error] ?? 'Speech recognition stopped working.');
    };
    recognition.onend = () => current() && onEnd();
    recognition.start();
  }

  #listenForHush() {
    const onHeard = (heard) => {
      // Its own voice may be what was heard.
      const own = [...this.#utterances].some(({ text }) => mentionsHush(text));
      if (own || !mentionsHush(heard)) return;
      this.#silence();
      this.#takeTurn();
    };
    this.#recognize({ onHeard, onEnd: () => this.#listenForHush() });
  }

  /** `said` is what came before, when Chrome ended its run in the middle of it. */
  #listen(said = '') {
    let words = said;
    const finish = () => {
      this.#hush();
      const phrase = isHush(words) ? '' : words;
      // It had just finished talking by itself when it was told to stop.
      if (!phrase) this.onInterim('');
      this.#listen();
      if (phrase) this.onPhrase(phrase);
    };
    const onHeard = (heard, isFinal) => {
      this.#quietSince = Date.now();
      words = [said, heard].filter(Boolean).join(' ');
      this.onInterim(words);
      this.#endPause();
      // While a task runs, nothing but "stop" is waited for, so it need not be the end of a sentence.
      if (isStop(words) && (isFinal || this.#busy)) finish();
      else if (words) this.#pause = after(PAUSE_MS, finish);
    };
    const onEnd = () => {
      if (!words && !this.#busy && Date.now() - this.#quietSince > QUIET_LIMIT_MS) {
        this.#fail('Stopped listening after a minute of silence.');
        return;
      }
      this.#listen(words);
    };
    this.#enter('listening');
    this.#recognize({ continuous: true, onHeard, onEnd });
  }
}
