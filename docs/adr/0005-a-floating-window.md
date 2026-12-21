# 5. A floating window

Replaces the side panel of 0001.

## Context

The side panel pushes the page aside. The user wanted the app over everything, small when not needed, and still listening then.

## Choice

- **Chrome's always-on-top window (Document Picture-in-Picture).** An overlay drawn into each page would vanish at every page load, show up in the model's pictures and need access to every site.
- **A window of its own stays behind it, minimized.** Chrome opens a floating window only from a click in a page with a window, and closes it with that page. The app runs in that window; only its elements move.
- **The small bar is the same controls restyled,** not a second set.
- **Timers run in a worker** (`extension/shared/timers.js`). Chrome all but stops those of a window that has been hidden for a few minutes.
- **No side panel.** It was kept beside the floating window at first, and the app kept opening docked, pushing the page aside again.
- **The icon opens the small bar, and the first press on it floats it.** Pressing the icon does not count as a press in a page, so it cannot float by itself.
- **The bar grows for Chrome's strip.** While a task runs, Chrome says that the browser is being debugged in every window, the floating one included, and that would cover the bar.

## What Chrome's docs do not say

`chrome.windows` reports the floating window as a normal browser window. Only `alwaysOnTop` tells it apart.
