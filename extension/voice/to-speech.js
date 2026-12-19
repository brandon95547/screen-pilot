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

const HUSH = /\b(?:(?:stop|quit) (?:talking|speaking)|be quiet|shut up)\b/i;

/** Whether it was told to stop talking somewhere in this, which may be mixed with its own words. */
export const mentionsHush = (heard) => HUSH.test(heard);

/** Whether that is all that was said. */
export const isHush = (phrase) => mentionsHush(phrase) && /^(?:please|now|[\s.,!])*$/i.test(phrase.replace(HUSH, ''));
