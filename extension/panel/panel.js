import { describe } from '../agent/describe.js';
import { Task } from '../agent/task.js';
import { microphoneAllowed } from '../voice/permission.js';
import { isStop } from '../voice/to-speech.js';
import { Voice } from '../voice/voice.js';
import { browserWindow } from '../window.js';
import { Place } from './place.js';
import { View } from './view.js';

const mac = navigator.userAgentData.platform === 'macOS';

const LONGEST_SPOKEN = 80;

let task = null;
let answer = null;
let working = false;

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
    show('ready');
  },
  onVoice: toggleVoice,
  onShrink: () => place.toggleShrunk(),
});

const place = new Place({ ...view.parts, onShrunk: (shrunk) => view.showShrunk(shrunk) });

const voice = new Voice({
  onState: (state) => view.showVoice(state),
  onInterim: (text) => view.draft(text),
  onPhrase: (phrase) => {
    if (isStop(phrase)) {
      view.draft('');
      // With nothing running, it means the listening itself.
      if (working || answer) task?.stop();
      else voice.stop();
    } else if (!working) {
      view.draft(phrase);
      view.send();
    }
  },
  onProblem: (sentence) => view.add('step', sentence),
});

async function toggleVoice() {
  if (voice.on) {
    voice.stop();
    view.draft('');
  } else if (await microphoneAllowed(await currentTab())) voice.start();
  else view.add('error', 'Chrome is not allowed to use the microphone.');
}

function show(state) {
  working = state === 'working';
  voice.busy = working;
  view.show(state);
}

/** For what the user should hear as well as read. */
function tell(kind, text) {
  view.add(kind, text);
  voice.speak(text);
}

const user = {
  say: (text) => tell('agent', text),
  saw: (action) => {
    const line = describe(action);
    if (line) view.add('step', line);
  },
  approve: async (what, where) => {
    // A long reason is easier to read than to hear.
    voice.speak(`I need your OK in the panel. ${what.length <= LONGEST_SPOKEN ? `${what}?` : ''}`);
    const allowed = await view.approve(what, where, task.signal);
    view.add('step', `${what}: ${allowed ? 'allowed' : 'not allowed'}`);
    return allowed;
  },
  ask: async (question) => {
    tell('agent', question);
    show('answering');
    const { signal } = task;
    try {
      return await new Promise((resolve, reject) => {
        answer = resolve;
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    } finally {
      answer = null;
      show('working');
    }
  },
};

async function currentTab() {
  const { id } = await browserWindow();
  const [tab] = await chrome.tabs.query({ active: true, windowId: id });
  return tab;
}

async function endTask() {
  const ending = task;
  task = null;
  await ending?.close();
}

async function run(message) {
  show('working');
  try {
    const tab = await currentTab();
    task ??= new Task({ tab, mac, user });
    await task.request(message, tab);
    show('finished');
  } catch (error) {
    // A task that stopped partway can't be picked up again, so the next message starts a new one.
    if (task?.stopped) view.add('step', 'Stopped');
    else {
      console.error(error);
      tell('error', error.message);
    }
    await endTask();
    show('ready');
  }
}
