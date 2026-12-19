let asking = null;

/**
 * Resolves once Chrome may use the microphone, and to false if the user said no. The side panel cannot
 * show Chrome's question, so a tab asks it the first time.
 */
export function microphoneAllowed() {
  asking ??= ask().finally(() => (asking = null));
  return asking;
}

async function ask() {
  const permission = await navigator.permissions.query({ name: 'microphone' });
  if (permission.state === 'granted') return true;

  const [from] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const url = chrome.runtime.getURL(`voice/microphone.html?back=${from?.id ?? ''}`);
  const { id } = await chrome.tabs.create({ url });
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
