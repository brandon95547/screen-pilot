// Looks at the one element an action is about to touch, only to know a password field or a CAPTCHA.
// It stays on this computer and is never sent to the model.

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
  return { kind: secret ? 'secret' : 'other' };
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
  if (target.kind !== 'frame') return { target };

  const { objectId } = await evaluate('hiddenFrame', false);
  const { node } = await cdp.send('DOM.describeNode', { objectId }, { sessionId });
  return { target, inner: { frameId: node.frameId, sessionId: cdp.frameSession(node.frameId) ?? sessionId } };
}

/**
 * What is at this point of the page, or, with no point, what has the keyboard focus: a secret, a captcha,
 * other, or a frame when it is in a part of the page that can't be looked into.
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
  return found.target.kind;
}
