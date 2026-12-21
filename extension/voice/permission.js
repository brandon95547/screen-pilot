let asking = null;

/**
 * Resolves once Chrome may use the microphone, and to false if the user said no. The panel cannot show
 * Chrome's question, so a tab asks it the first time, and then goes back to `from`.
 */
export function microphoneAllowed(from) {
  asking ??= ask(from).finally(() => (asking = null));
  return asking;
}

async function ask(from) {
  const permission = await navigator.permissions.query({ name: 'microphone' });
  if (permission.state === 'granted') return true;

  const url = chrome.runtime.getURL(`voice/microphone.html?back=${from.id}`);
  const { id } = await chrome.tabs.create({ url, windowId: from.windowId });
  await chrome.windows.update(from.windowId, { focused: true });
  return new Promise((resolve) => {
    const finish = (allowed) => {
      permission.onchange = null;
      chrome.tabs.onRemoved.removeListener(onRemoved);
      resolve(allowed);
    };
    const onRemoved = (closed) => closed === id && finish(permission.state === 'granted');
    chrome.tabs.onRemoved.addListener(onRemoved);
    permission.onchange = () => permission.state === 'granted' && finish(true);
  });
}
