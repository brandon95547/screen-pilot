const HISTORY = { back: 'Going back', forward: 'Going forward', reload: 'Reloading' };

/** One short line for the log: what the model says it is doing, or else what it does. */
export function describe(action) {
  if (action.note) return action.note;
  switch (action.type) {
    case 'navigate':
      return HISTORY[action.url] ?? `Opening ${action.url}`;
    case 'screenshot':
      return 'Looking at the page';
    case 'zoom':
      return 'Looking closer';
    case 'click':
      return action.button === 'right' ? 'Right-clicking' : 'Clicking';
    case 'hover':
      return 'Pointing';
    case 'drag':
      return 'Dragging';
    case 'scroll':
      return `Scrolling ${action.direction}`;
    case 'type':
      return `Typing “${action.text.length > 60 ? `${action.text.slice(0, 60)}…` : action.text}”`;
    case 'key':
      return `Pressing ${action.keys}`;
    case 'wait':
      return 'Waiting';
    case 'new_tab':
      return 'Opening a tab';
    case 'list_tabs':
      return 'Looking at your open tabs';
    case 'switch_tab':
      return 'Switching tabs';
    case 'close_tab':
      return 'Closing a tab';
    default:
      return '';
  }
}
