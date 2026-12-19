import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isStop, toSpeech } from '../extension/voice/to-speech.js';
import { Voice } from '../extension/voice/voice.js';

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
  it('shows the words as they come and passes them on once, after the pause', () => {
    ears[0].onresult(result('open the', false));
    expect(heard.onInterim).toHaveBeenLastCalledWith('open the');
    ears[0].onresult(result('open the first one', true));
    expect(heard.onPhrase).not.toHaveBeenCalled();
    ears[0].onend();
    expect(heard.onPhrase).toHaveBeenCalledExactlyOnceWith('open the first one');
    expect(ears).toHaveLength(2);
  });

  it('does not listen while it speaks, and listens again after the last sentence', () => {
    voice.speak('One.');
    voice.speak('Two.');
    ears[0].onresult(result('One.', true));
    said[0].onend();
    expect(ears).toHaveLength(1);
    said[1].onend();
    expect(ears).toHaveLength(2);
    expect(heard.onInterim).not.toHaveBeenCalled();
    expect(heard.onState.mock.calls.flat()).toEqual(['listening', 'speaking', 'listening']);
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
