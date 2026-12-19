// Decides, on this computer and without the model, which actions wait for the user.

const CONSEQUENCES =
  /\b(send|post|publish|tweet|repost|reply|share|submit|comment|delete|remove|discard|erase|buy|purchase|order|pay|checkout|check out|donate|transfer|confirm|accept|agree|allow|authorize|subscribe|unsubscribe|join|apply|book|block|report|unfollow|unfriend|deactivate|sign up|create account|log out|sign out)\b/i;
const LONGEST_BUTTON = 80;
// A long link is a headline or a search result, not a command.
const LONGEST_LINK = 25;

const ASK = 'ask';
const REFUSE = 'refuse';

function pressing({ kind, label }) {
  if (kind === 'frame') return { verdict: ASK, what: 'Click inside a part of the page that Screen Pilot cannot check' };
  const longest = kind === 'link' ? LONGEST_LINK : LONGEST_BUTTON;
  const consequential = (kind === 'button' || kind === 'link') && label.length <= longest && CONSEQUENCES.test(label);
  return consequential ? { verdict: ASK, what: `Click “${label}”` } : null;
}

/** Null when the action may go ahead. `target` is what inspect.js found under the pointer or in focus. */
export function reviewClick(target) {
  return pressing(target);
}

export function reviewTyping(target) {
  if (target.kind !== 'secret') return null;
  return {
    verdict: REFUSE,
    what: 'Passwords, codes and card numbers are for the user to type. Ask them to fill this in, then go on.',
  };
}

/** For Enter. In a message box it usually sends, and in a form it submits. A search goes ahead. */
export function reviewEnter(target) {
  if (target.kind === 'search') return null;
  if (target.kind === 'editor') return { verdict: ASK, what: 'Press Enter in a text box, which may send it' };
  if (target.kind === 'frame')
    return { verdict: ASK, what: 'Press Enter in a part of the page that Screen Pilot cannot check' };
  if (target.kind === 'secret') return { verdict: ASK, what: 'Press Enter to submit what you typed' };
  if (target.kind === 'field') {
    return CONSEQUENCES.test(target.label) ? { verdict: ASK, what: `Submit the form (“${target.label}”)` } : null;
  }
  return pressing(target);
}

export { ASK, REFUSE };
