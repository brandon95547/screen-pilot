import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isStop, toSpeech } from '../extension/voice/to-speech.js';
import { Voice } from '../extension/voice/voice.js';

// There is no worker here, and the fake clock only moves the page's own timers.
vi.mock('../extension/shared/timers.js', () => ({
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
}));

let ears, said, heard, voice;

beforeEach(() => {
  vi.useFakeTimers();
  ears = [];
  said = [];
  heard = { onState: vi.fn(), onInterim: vi.fn(), onPhrase: vi.fn(), onProblem: vi.fn() };
  vi.stubGlobal('navigator', { language: 'en-US' });
  vi.stubGlobal(
    'webkitSpeechRecognition',
    class {
      constructor() {
        ears.push(this);
      }
      start() {}
      abort() {
        this.onend();
      }
    },
  );
  vi.stubGlobal('SpeechSynthesisUtterance', function (text) {
    this.text = text;
  });
  vi.stubGlobal('speechSynthesis', { speak: (utterance) => said.push(utterance), cancel: vi.fn() });
  voice = new Voice(heard);
  voice.start();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const result = (transcript, isFinal) => ({ results: [Object.assign([{ transcript }], { isFinal })] });

describe('a spoken conversation', () => {
  const hear = (transcript, isFinal = true) => ears.at(-1).onresult(result(transcript, isFinal));
  const pause = () => vi.advanceTimersByTime(2_000);

  it('shows the words as they come and passes them on once, after a real pause', () => {
    hear('open the', false);
    expect(heard.onInterim).toHaveBeenLastCalledWith('open the');
    vi.advanceTimersByTime(1_500);
    hear('open the first one');
    vi.advanceTimersByTime(1_500);
    expect(heard.onPhrase).not.toHaveBeenCalled();
    pause();
    expect(heard.onPhrase).toHaveBeenCalledExactlyOnceWith('open the first one');
  });

  it('keeps a sentence together when Chrome ends its run in the middle', () => {
    hear('find the email from');
    ears.at(-1).onend();
    vi.advanceTimersByTime(1_000);
    hear('Jesse');
    expect(heard.onInterim).toHaveBeenLastCalledWith('find the email from Jesse');
    ears.at(-1).onend();
    pause();
    expect(heard.onPhrase).toHaveBeenCalledExactlyOnceWith('find the email from Jesse');
  });

  it('does not send words again that were sent by hand', () => {
    hear('open the first one');
    voice.busy = true;
    pause();
    expect(heard.onPhrase).not.toHaveBeenCalled();
  });

  it('stops a task at once, without waiting for the pause', () => {
    voice.busy = true;
    hear('stop', false);
    expect(heard.onPhrase).toHaveBeenCalledExactlyOnceWith('stop');
  });

  it('takes nothing it hears while speaking as a request, and listens again after the last sentence', () => {
    voice.speak('One.');
    voice.speak('Two.');
    ears.at(-1).onresult(result('One.', true));
    ears.at(-1).onend();
    said[0].onend();
    expect(voice.on).toBe(true);
    said[1].onend();
    expect(heard.onInterim).not.toHaveBeenCalled();
    expect(heard.onPhrase).not.toHaveBeenCalled();
    expect(heard.onState.mock.calls.flat()).toEqual(['listening', 'speaking', 'listening']);
  });

  it('stops talking when told to, even over its own voice, and listens for the next request', () => {
    voice.speak('A long reply.');
    voice.speak('And more of it.');
    ears.at(-1).onresult(result('a long reply stop talking', false));
    expect(globalThis.speechSynthesis.cancel).toHaveBeenCalledOnce();
    for (const utterance of said) utterance.onend();
    expect(heard.onState.mock.calls.flat()).toEqual(['listening', 'speaking', 'listening']);
    hear('open the second one');
    pause();
    expect(heard.onPhrase).toHaveBeenCalledExactlyOnceWith('open the second one');
  });

  it('is not cut short by its own words', () => {
    voice.speak('Say stop talking to interrupt me.');
    ears.at(-1).onresult(result('say stop talking', false));
    expect(globalThis.speechSynthesis.cancel).not.toHaveBeenCalled();
  });

  it('does not take "stop talking" for a task when it has just finished', () => {
    hear('Stop talking.');
    pause();
    expect(heard.onPhrase).not.toHaveBeenCalled();
    expect(heard.onInterim).toHaveBeenLastCalledWith('');
    expect(voice.on).toBe(true);
  });

  it('says nothing and stays off once it is turned off', () => {
    voice.speak('One.');
    voice.stop();
    said[0].onend();
    voice.speak('Two.');
    expect(said).toHaveLength(1);
    expect(voice.on).toBe(false);
  });

  it('turns itself off after a minute of silence, but not while a task runs', () => {
    voice.busy = true;
    vi.advanceTimersByTime(90_000);
    ears.at(-1).onend();
    expect(voice.on).toBe(true);
    voice.busy = false;
    vi.advanceTimersByTime(61_000);
    ears.at(-1).onend();
    expect(voice.on).toBe(false);
    expect(heard.onProblem).toHaveBeenCalledWith(expect.stringContaining('silence'));
  });

  it('says why it stopped, and takes silence as no problem', () => {
    ears[0].onerror({ error: 'no-speech' });
    expect(voice.on).toBe(true);
    ears[0].onerror({ error: 'not-allowed' });
    expect(voice.on).toBe(false);
    expect(heard.onProblem).toHaveBeenCalledWith(expect.stringContaining('microphone'));
  });
});

it('reads a reply without its marks and addresses', () => {
  expect(toSpeech('## Done\n- **Two** new [emails](https://a.example)\n- See https://b.example/x')).toBe(
    'Done Two new emails See a link',
  );
});

it('knows a word to stop from a task that begins with one', () => {
  for (const phrase of ['stop', 'Stop.', 'please stop', 'cancel that', 'stop listening'])
    expect(isStop(phrase)).toBe(true);
  for (const phrase of ['stop the video on this page', 'cancel my order']) expect(isStop(phrase)).toBe(false);
});
