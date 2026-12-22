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
    case 'find_files':
      return action.words ? `Looking for “${action.words}” on your computer` : 'Looking at your newest files';
    case 'read_document':
      return 'Reading a company document';
    case 'log_work':
      return 'Writing in the work log';
    case 'mark_published':
      return 'Updating the list of published videos';
    case 'add_note':
      return 'Adding to the notes';
    case 'write_page':
      return `Writing ${action.name}`;
    case 'search_web':
      return `Searching the web for “${action.query.length > 60 ? `${action.query.slice(0, 60)}…` : action.query}”`;
    case 'read_web_page':
      return 'Reading a web page';
    case 'attach_files':
      return 'Adding the file';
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

const MOST_OPTIONS = 60;

/** Chrome opens a drop-down list outside the page, where no picture shows it, so the model is told what it holds. */
export function describeList(options) {
  const shown = options.slice(0, MOST_OPTIONS).map((option) => JSON.stringify(option));
  const rest = options.length - shown.length;
  return `This is a drop-down list that screenshots do not show. It has the focus now. To choose, type one option exactly: ${shown.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}.`;
}
