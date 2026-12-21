// Looks at the one element an action is about to touch, only to know a password field, a CAPTCHA, a
// disabled control, a drop-down list or a small control the pointer just missed. The model is told only what it
// can't see for itself: a list's options, and that it missed.

/* Runs inside the page, so it can use nothing from this file. */
function describeInPage(point) {
  const captcha = /\/recaptcha\/|\bhcaptcha\.com\/|\/\/challenges\.cloudflare\.com\//;
  if (window !== top && captcha.test(location.href)) return { kind: 'captcha' };
  const inner = (element) => {
    if (element?.shadowRoot) return element.shadowRoot;
    if (element?.tagName !== 'IFRAME' && element?.tagName !== 'FRAME') return null;
    return element.contentDocument ?? 'hidden';
  };
  let root = document;
  let { x, y } = point ?? {};
  let element = null;
  for (;;) {
    const next = point ? root.elementFromPoint(x, y) : root.activeElement;
    if (!next || next === element) break;
    element = next;
    const inside = inner(element);
    if (!inside) break;
    if (inside === 'hidden' || inside.nodeType === Node.DOCUMENT_NODE) {
      const box = element.getBoundingClientRect();
      x -= box.left + element.clientLeft;
      y -= box.top + element.clientTop;
    }
    if (inside === 'hidden') {
      // Left for describeTarget, which can go on inside it.
      globalThis.hiddenFrame = element;
      return { kind: 'frame', point: point && { x, y } };
    }
    root = inside;
  }
  if (!element) return { kind: 'other' };

  const field = element.closest('input, select');
  const secret =
    field && (field.type === 'password' || /\b(cc-|current-password|new-password)/.test(field.autocomplete));
  if (secret) return { kind: 'secret' };
  if (element.closest(':disabled, [aria-disabled="true"]')) return { kind: 'disabled' };
  // One that opens, not a list that is on the page already.
  const list = element.closest('select:enabled:not([multiple])');
  if (!list || list.size > 1) {
    const controls =
      'a[href], button, input, select, textarea, label, summary, video[controls], audio[controls], [contenteditable], [role="button"], [role="link"], [role^="menuitem"], [role="option"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="slider"]';
    if (!point || element.closest(controls) || getComputedStyle(element).cursor === 'pointer') return { kind: 'other' };
    const near = [...root.querySelectorAll(controls)]
      .map((control) => {
        const box = control.getBoundingClientRect();
        const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        const away = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
        return { control, box, center, away };
      })
      .filter(
        ({ box, away }) => away <= 14 && Math.min(box.width, box.height) > 4 && Math.max(box.width, box.height) <= 56,
      )
      .filter(({ control, center }) => control.contains(root.elementFromPoint(center.x, center.y)))
      .sort((one, other) => one.away - other.away)[0];
    if (!near) return { kind: 'nothing' };
    return { kind: 'nothing', near: { x: near.center.x - x, y: near.center.y - y } };
  }
  globalThis.dropDown = list;
  return { kind: 'list' };
}

/* These two run inside the page as well, after describeInPage has found a list. */
function listOptions() {
  const list = globalThis.dropDown;
  list.focus();
  return [...list.options].filter((option) => !option.disabled).map((option) => option.label.trim());
}

function chooseOption(wanted) {
  const list = globalThis.dropDown;
  const plain = (text) => text.trim().replace(/\s+/g, ' ').toLowerCase();
  const option = [...list.options].find(({ disabled, label }) => !disabled && plain(label) === plain(wanted));
  if (!option) return false;
  option.selected = true;
  for (const type of ['input', 'change']) list.dispatchEvent(new Event(type, { bubbles: true }));
  return true;
}

/* Runs inside the page too. What it holds while a video plays, when no two pictures of it are the same; or null. */
function holdsWhilePlaying() {
  if (![...document.querySelectorAll('video')].some((video) => !video.paused)) return null;
  const elements = [...document.querySelectorAll('body *')];
  const scrolled = elements.reduce((sum, { scrollTop, scrollLeft }) => sum + scrollTop + scrollLeft, 0);
  const pictures = [...document.images].map((image) => image.currentSrc);
  const fields = [...document.querySelectorAll('input:not([type="password"]), textarea, select')].map(
    ({ value, checked }) => `${value} ${checked}`,
  );
  const place = [location.href, scrollX, scrollY, scrolled, elements.length];
  return JSON.stringify([place, document.body.innerText, pictures, fields]);
}

const DEEPEST_FRAME = 8;

/** Runs in an isolated world, so the page's own scripts cannot change the answer. */
async function describeInFrame(cdp, { frameId, sessionId }, point) {
  const { executionContextId: contextId } = await cdp.send('Page.createIsolatedWorld', { frameId }, { sessionId });
  const evaluate = async (expression, returnByValue) => {
    const params = { expression, contextId, returnByValue };
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', params, { sessionId });
    if (exceptionDetails) throw new Error('The page could not be checked before acting.');
    return result;
  };
  const { value: target } = await evaluate(`(${describeInPage})(${JSON.stringify(point)})`, true);
  const run = async (inPage, input) => (await evaluate(`(${inPage})(${JSON.stringify(input)})`, true)).value;
  if (target.kind === 'list') {
    const list = { options: () => run(listOptions), choose: (option) => run(chooseOption, option) };
    return { target: { ...target, ...list } };
  }
  if (target.kind !== 'frame') return { target };

  const { objectId } = await evaluate('hiddenFrame', false);
  const { node } = await cdp.send('DOM.describeNode', { objectId }, { sessionId });
  return { target, inner: { frameId: node.frameId, sessionId: cdp.frameSession(node.frameId) ?? sessionId } };
}

/**
 * What is at this point of the page, or, with no point, what has the keyboard focus. Its `kind` is secret,
 * captcha, disabled, list, nothing when a click there meets no control, other, or frame when it is in a part of the
 * page that can't be looked into. A list has `options()`, which gives it the focus too, and `choose(option)`.
 * Nothing has `near` when a small control is just beside the point: how far its middle is from there.
 */
export async function describeTarget(cdp, point = null) {
  const { frameTree } = await cdp.send('Page.getFrameTree');
  let found = await describeInFrame(cdp, { frameId: frameTree.frame.id }, point);
  for (let depth = 0; found.inner && depth < DEEPEST_FRAME; depth += 1) {
    try {
      found = await describeInFrame(cdp, found.inner, found.target.point);
    } catch (error) {
      console.warn('A frame could not be checked.', error);
      break;
    }
  }
  return found.target;
}

/** What the page holds, if a video is playing in it and pictures can't tell whether it changed. Otherwise null. */
export async function pageWhilePlaying(cdp) {
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId: contextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id });
  const params = { expression: `(${holdsWhilePlaying})()`, contextId, returnByValue: true };
  return (await cdp.send('Runtime.evaluate', params)).result.value ?? null;
}
