// Reads the one element an action is about to touch, only so the approval rules can tell a Send button
// from a tab or a search box. It stays on this computer and is never sent to the model.

/* Runs inside the page, so it can use nothing from this file. */
function describeInPage(point) {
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
    if (inside === 'hidden') return { kind: 'frame', label: '' };
    if (!inside) break;
    if (inside.nodeType === Node.DOCUMENT_NODE) {
      const box = element.getBoundingClientRect();
      x -= box.left + element.clientLeft;
      y -= box.top + element.clientTop;
    }
    root = inside;
  }
  if (!element) return { kind: 'other', label: '' };

  const labelOf = (control) => {
    const named = (control.getAttribute('aria-labelledby') ?? '')
      .split(/\s+/)
      .map((id) => id && control.getRootNode().getElementById?.(id)?.textContent)
      .filter(Boolean)
      .join(' ');
    const text = named || control.getAttribute('aria-label') || control.innerText || control.value || '';
    return (text || control.title || control.querySelector?.('img[alt]')?.alt || '').trim().replace(/\s+/g, ' ');
  };

  const editor = element.closest('textarea, [contenteditable]:not([contenteditable="false"])');
  const field = element.closest('input, select');
  const isButtonInput = field && ['submit', 'button', 'image', 'reset'].includes(field.type);
  const secret =
    field &&
    (field.type === 'password' || /\b(cc-|one-time-code|current-password|new-password)/.test(field.autocomplete));
  if (secret) return { kind: 'secret', label: '' };
  // A search box can be a textarea, as Google's is, but Enter in it only searches.
  const box = element.closest('input, textarea');
  const isSearch =
    box?.matches('[type="search"], [role="searchbox"], [enterkeyhint="search"]') ||
    box?.closest('search, [role="search"]');
  if (isSearch && !isButtonInput) return { kind: 'search', label: '' };
  if (editor) return { kind: 'editor', label: '' };
  if (field && !isButtonInput) {
    const submit = field.form?.querySelector('button:not([type="button"]):not([type="reset"]), input[type="submit"]');
    return { kind: 'field', label: submit ? labelOf(submit) : '' };
  }
  const control = element.closest(
    'button, input, summary, a[href], [role="button"], [role^="menuitem"], [role="link"]',
  );
  if (!control) return { kind: 'other', label: '' };
  const isLink = control.matches('a[href]:not([role="button"]), [role="link"]');
  return { kind: isLink ? 'link' : 'button', label: labelOf(control) };
}

/** What is at this point of the page, or, with no point, what has the keyboard focus. */
export async function describeTarget(cdp, point = null) {
  const { frameTree } = await cdp.send('Page.getFrameTree');
  // An isolated world, so the page's own scripts cannot change the answer.
  const { executionContextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id });
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
    expression: `(${describeInPage})(${JSON.stringify(point)})`,
    contextId: executionContextId,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error('The page could not be checked before acting.');
  return result.value;
}
