const PAGE = 'panel/panel.html';
const SIZE = { width: 380, height: 90 };

// Chrome counts the floating window as a browser window like any other, except that it stays on top.
const isBrowser = (candidate) => candidate.type === 'normal' && !candidate.alwaysOnTop;

let latest = null;

/** Keeps up with the browser window the user was last in, for while the floating one has the focus. */
export function followBrowser() {
  const note = async (id) => {
    if (id === chrome.windows.WINDOW_ID_NONE) return;
    // It may have closed already, and then it isn't the one.
    const focused = await chrome.windows.get(id).catch(() => null);
    if (focused && isBrowser(focused)) latest = id;
  };
  chrome.windows.onFocusChanged.addListener(note);
  chrome.windows.getLastFocused({ windowTypes: ['normal'] }).then(({ id }) => note(id));
}

/** The browser window the user was last in. */
export async function browserWindow() {
  const focused = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
  if (isBrowser(focused)) return focused;
  const open = (await chrome.windows.getAll({ windowTypes: ['normal'] })).filter(isBrowser);
  return open.find(({ id }) => id === latest) ?? open[0];
}

/** The floating window, while there is one. Chrome allows one at a time. */
export async function floatingWindow() {
  return (await chrome.windows.getAll()).find(({ alwaysOnTop }) => alwaysOnTop);
}

/** Opens Screen Pilot in a small window of its own, or brings forward the one that is open. */
export async function openWindow() {
  const url = chrome.runtime.getURL(PAGE);
  const [open] = await chrome.tabs.query({ url });
  if (open) {
    // Minimized, it has only left its place to the floating one.
    const { state } = await chrome.windows.get(open.windowId);
    const floating = state === 'minimized' && (await floatingWindow());
    if (floating) return chrome.windows.update(floating.id, { focused: true });
    return chrome.windows.update(open.windowId, { state: 'normal', focused: true });
  }
  const { left, top, width } = await browserWindow();
  const page = { url, type: 'popup', ...SIZE };
  const corner = { left: left + width - SIZE.width - 40, top: top + 100 };
  // Chrome refuses a place that is mostly off the screen, and then it may choose one itself.
  return chrome.windows.create({ ...page, ...corner }).catch(() => chrome.windows.create(page));
}
