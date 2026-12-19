// The task runs in the side panel, which stays awake while it is open. Closing the panel stops the task.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
