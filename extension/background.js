import { openWindow } from './window.js';

// The task runs in that window's page, which stays awake while it is open. Closing it stops the task.
chrome.action.onClicked.addListener(openWindow);
