import { describe } from '../agent/describe.js';
import { Task } from '../agent/task.js';
import { View } from './view.js';

const mac = navigator.userAgentData.platform === 'macOS';

let task = null;
let answer = null;

const view = new View({
  onSend: (text) => {
    view.add('user', text);
    if (answer) answer(text);
    else run(text);
  },
  onStop: () => task?.stop(),
  onNewTask: async () => {
    await endTask();
    view.clear();
    view.show('ready');
  },
});

const user = {
  say: (text) => view.add('agent', text),
  saw: (action) => {
    const line = describe(action);
    if (line) view.add('step', line);
  },
  approve: async (what, where) => {
    const allowed = await view.approve(what, where, task.signal);
    view.add('step', `${what}: ${allowed ? 'allowed' : 'not allowed'}`);
    return allowed;
  },
  ask: async (question) => {
    view.add('agent', question);
    view.show('answering');
    const { signal } = task;
    try {
      return await new Promise((resolve, reject) => {
        answer = resolve;
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    } finally {
      answer = null;
      view.show('working');
    }
  },
};

async function currentTab() {
  const browserWindow = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
  const [tab] = await chrome.tabs.query({ active: true, windowId: browserWindow.id });
  return tab;
}

async function endTask() {
  const ending = task;
  task = null;
  await ending?.close();
}

async function run(message) {
  view.show('working');
  try {
    task ??= new Task({ tab: await currentTab(), mac, user });
    await task.request(message);
    view.show('finished');
  } catch (error) {
    // A task that stopped partway can't be picked up again, so the next message starts a new one.
    if (task?.stopped) view.add('step', 'Stopped');
    else {
      console.error(error);
      view.add('error', error.message);
    }
    await endTask();
    view.show('ready');
  }
}
