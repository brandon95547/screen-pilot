/** A reply as it should be said aloud: without the marks and addresses that only make sense on a screen. */
export function toSpeech(text) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/^\s*(?:[-*•]|#+)\s+/gm, '')
    .replace(/[*_`]{1,3}(?=\S)|(?<=\S)[*_`]{1,3}/g, (mark) => (mark === '_' ? ' ' : ''))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whether a phrase tells it to stop, rather than being something to do. */
export const isStop = (phrase) => /^(please )?(stop|cancel)( (it|that|now|please|listening))?[.!]?$/i.test(phrase);
