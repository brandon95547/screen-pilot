// Asks for the microphone once, then goes back to the tab the user came from.
try {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  for (const track of stream.getTracks()) track.stop();
  const back = Number(new URLSearchParams(location.search).get('back'));
  // That tab may have been closed in the meantime.
  if (back) await chrome.tabs.update(back, { active: true }).catch(() => {});
  const { id } = await chrome.tabs.getCurrent();
  await chrome.tabs.remove(id);
} catch (error) {
  console.error(error);
  document.getElementById('state').textContent =
    'Chrome was not allowed to use the microphone. Press the icon at the left of the address bar to change that, then reload this page.';
}
