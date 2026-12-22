// Drives the real extension in real Chrome, in a fresh profile, with a scripted model in place of a paid one.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { createApp } from '../server/app.js';
import { extensionId } from '../server/extension-id.js';
import { createDocumentReader, createFileFinder } from '../server/files.js';
import { Sessions } from '../server/sessions.js';
import { createPublishedVideos } from '../server/published-videos.js';
import { createWorkLog } from '../server/work-log.js';

const extension = fileURLToPath(new URL('../extension', import.meta.url));
const id = extensionId(JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8')).key);
const html = readFileSync(new URL('page.html', import.meta.url));
const frameHtml = readFileSync(new URL('frame.html', import.meta.url));

const received = [];
let script = [];
const startConversation = () => ({
  imageType: 'image/png',
  send: async (input) => {
    received.push(input);
    const next = script.shift();
    const actions = typeof next === 'function' ? next(input) : next;
    if (!actions) return { text: 'All done.', actions: [], done: true };
    return {
      text: '',
      actions: actions.map((action, index) => ({ id: `${received.length}-${index}`, ...action })),
      done: false,
    };
  },
});

const folder = mkdtempSync(join(tmpdir(), 'screen-pilot-files-'));
writeFileSync(join(folder, 'golf shoes.txt'), 'shoes');
writeFileSync(join(folder, 'unrelated.txt'), 'no');

const listen = (server, port) =>
  new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
const api = createApp({
  sessions: new Sessions({ startConversation }),
  findFiles: createFileFinder({ folders: [folder] }),
  readDocument: createDocumentReader({ folders: [folder] }),
  logWork: createWorkLog({ folder }),
  markPublished: createPublishedVideos({ folder }),
  allowedOrigin: `chrome-extension://${id}`,
});
const site = createServer((request, response) =>
  response.writeHead(200, { 'content-type': 'text/html' }).end(request.url.endsWith('/frame') ? frameHtml : html),
);
await listen(api, 0);
await listen(site, 0);
const home = `http://127.0.0.1:${site.address().port}/`;

// A copy that asks this test's own server, so it can run while the real one does.
const extensionPath = mkdtempSync(join(tmpdir(), 'screen-pilot-'));
cpSync(extension, extensionPath, { recursive: true });
for (const file of ['manifest.json', 'config.js']) {
  const path = join(extensionPath, file);
  writeFileSync(path, readFileSync(path, 'utf8').replace(':8765', `:${api.address().port}`));
}

const browser = await puppeteer.launch({
  channel: 'chrome',
  headless: true,
  pipe: true,
  enableExtensions: true,
  defaultViewport: null,
  // Not --window-size, which would also set the size of the floating window.
  args: ['--screen-info={1728x1117}'],
});

const click = (y, extra) => ({ type: 'click', x: 140, y, button: 'left', count: 1, ...extra });
const statuses = (input) => input.results.map((result) => result.status);

try {
  assert.equal((await browser.installExtension(extensionPath)).id, id, 'the server works out the id Chrome gives');
  const [page] = await browser.pages();
  await page.goto(home);

  // Pressing the icon needs a person, so this says it was pressed.
  const worker = await (await browser.waitForTarget((target) => target.type() === 'service_worker')).worker();
  const pressIcon = () => worker.evaluate(() => chrome.action.onClicked.dispatch());
  await worker.evaluate(async () => {
    const { id } = await chrome.windows.getLastFocused();
    await chrome.windows.update(id, { width: 1200, height: 900 });
  });
  const pageWidth = () => page.evaluate(() => innerWidth);
  const widthBefore = await pageWidth();
  await pressIcon();
  const panel = await (await browser.waitForTarget((target) => target.url().endsWith('/panel/panel.html'))).page();
  await panel.waitForSelector('#shell.shell-shrunk #voice');
  if (process.env.SCREENSHOT) await panel.screenshot({ path: `${process.env.SCREENSHOT}-opened.png` });

  // Any press floats it. Until that is tested at the end, Chrome refuses, and it works in its window.
  await panel.evaluate(() => {
    documentPictureInPicture.requestWindow = async () => Promise.reject(new Error('Not now'));
  });
  await panel.click('#shrink');
  await panel.waitForSelector('#message:enabled', { visible: true });

  const request = async (text, actions) => {
    script = actions;
    received.length = 0;
    await panel.waitForSelector('#message:enabled');
    await panel.type('#message', text);
    await panel.click('#send');
  };
  const finished = () => panel.waitForSelector('#new-task:not([hidden])', { timeout: 20_000 });
  const approval = () => panel.waitForSelector('#approval:not([hidden])', { timeout: 10_000 });

  // Sees the page, types and presses Send, as it was asked to.
  await request('Send my name', [
    [click(60), { type: 'type', text: 'Ada' }, click(120)],
    [
      { type: 'zoom', left: 0, top: 0, right: 300, bottom: 150 },
      { type: 'scroll', x: 300, y: 300, direction: 'down', amount: 3 },
    ],
  ]);
  if (process.env.SCREENSHOT) await panel.screenshot({ path: process.env.SCREENSHOT });
  await finished();
  assert.equal(await page.title(), 'Sent Ada');
  assert.ok(received[0].image.data.length > 1000, 'the first turn carries a picture');
  assert.deepEqual(statuses(received[1]), ['ok', 'ok', 'ok']);
  assert.ok(received[1].results[2].image, 'a picture of the outcome comes back by itself');
  assert.equal(received[1].results[2].tabs[0].title, 'Sent Ada');
  assert.deepEqual(statuses(received[2]), ['ok', 'ok']);
  assert.ok((await page.evaluate(() => scrollY)) > 0, 'the page scrolled');
  if (process.env.SEEN) writeFileSync(process.env.SEEN, Buffer.from(received[2].results[0].image.data, 'base64'));
  await page.evaluate(() => scrollTo(0, 0));

  // A follow-up: a step the model's provider flags and the user declines, one refused for a password field, and a link that opens a tab.
  await request('Now the rest', [
    [click(120, { confirm: 'it is risky' }), { type: 'wait', seconds: 1 }],
    [click(180), { type: 'type', text: 'secret' }],
    [click(240)],
    [{ type: 'navigate', url: 'chrome://settings' }],
  ]);
  await approval();
  assert.match(await panel.$eval('#approval-what', (element) => element.textContent), /it is risky/);
  await panel.click('#decline');
  await finished();
  assert.deepEqual(statuses(received[1]), ['error', 'skipped']);
  assert.match(received[1].results[0].text, /declined/);
  assert.equal(
    received[1].results[0].image.mediaType,
    'image/png',
    'a failed step still shows the page, as the model takes it',
  );
  assert.deepEqual(statuses(received[2]), ['ok', 'error']);
  assert.equal(await page.$eval('#password', (element) => element.value), '');
  const [opened] = received[3].results;
  assert.equal(opened.tabs.length, 2);
  assert.deepEqual(opened.openedTabIds, [opened.tabs[1].id]);
  assert.match(received[4].results[0].text, /Only web pages/);

  // Enter goes ahead, in a search box and in a message box.
  const enter = { type: 'key', keys: 'Enter', repeat: 1 };
  await request('Search, then chat', [
    [click(300), { type: 'type', text: 'dogs' }, enter],
    [click(360), enter],
  ]);
  await finished();
  assert.deepEqual(statuses(received[1]), ['ok', 'ok', 'ok']);
  assert.equal(received[1].results[2].tabs.find((tab) => tab.active).title, 'Searched dogs');
  assert.deepEqual(statuses(received[2]), ['ok', 'ok']);

  // A drop-down list, which no picture shows: it is told the options, and chooses by typing one.
  await request('Choose from the list', [
    [click(60, { x: 400 })],
    [{ type: 'type', text: 'send refund' }],
    [{ type: 'type', text: 'Nothing like it' }],
  ]);
  await finished();
  assert.match(received[1].results[0].text, /"Send refund", "Cancel order"/);
  assert.equal(received[2].results[0].tabs.find((tab) => tab.active).title, 'Chose Send refund');
  assert.match(received[3].results[0].text, /no option/);

  // A file from this computer, which the page gets without Chrome's file window.
  await request('Add the golf photo', [
    [{ type: 'attach_files', files: ['file-1'] }],
    [{ type: 'find_files', words: 'golf shoes' }],
    [click(60, { x: 640 })],
    [{ type: 'attach_files', files: ['file-1'] }],
    [{ type: 'attach_files', files: ['file-1'] }],
    [{ type: 'read_document', file: 'file-1' }],
    [
      { type: 'mark_published', videos: ['Shoes'], platform: 'X', status: 'published', reason: '' },
      { type: 'log_work', entry: 'Uploaded the shoes' },
    ],
  ]);
  await finished();
  assert.match(received[1].results[0].text, /find_files first/);
  assert.match(
    received[2].results[0].text,
    /^file-1: .*golf shoes\.txt \(.*, 1 KB\)\nTime since the task began: 0 minutes\.$/,
  );
  assert.match(received[3].results[0].text, /asking for a file/);
  assert.equal(received[4].results[0].tabs.find((tab) => tab.active).title, 'Got golf shoes.txt 5');
  assert.match(received[5].results[0].text, /has not asked/);
  assert.equal(
    received[6].results[0].text,
    'shoes\nTime since the task began: 0 minutes.',
    'it reads a document, and the server adds the time',
  );
  assert.ok(received[5].results[0].image, 'a step in the page comes back with a picture');
  assert.ok(!received[6].results[0].image, 'reading a document does not');
  assert.ok(!received[7].results.some((result) => result.image), 'writing in the company pages does not');
  assert.match(readFileSync(join(folder, 'Work log.md'), 'utf8'), /: Uploaded the shoes\n$/);
  assert.match(readFileSync(join(folder, 'Media Library/Published videos.md'), 'utf8'), /\n- Shoes\n {2}On: X\n$/);

  // A button that is off says so, and trying it over and over ends the task by itself.
  await request('Press the dead button', Array(9).fill([click(120, { x: 400 })]));
  await panel.waitForFunction(() => document.querySelector('#log').lastChild.textContent.includes('so I stopped'), {
    timeout: 15_000,
  });
  assert.match(received[1].results[0].text, /is disabled/);
  assert.ok(received.slice(1).some((turn) => /Do not repeat/.test(turn.results[0].text)));
  assert.ok(received.length <= 6, `it took ${received.length} turns to stop`);

  // A click just beside a small button still presses it, and a playing video does not hide that a step does nothing.
  await page.bringToFront();
  await page.goto(`${home}?playing`);
  await page.waitForFunction(() => !document.querySelector('#playing').paused);
  await request('Change the crop', [[click(202, { x: 576 })]]);
  await finished();
  assert.match(received[1].results[0].text, /just beside a small button/);
  assert.equal(received[1].results[0].tabs.find((tab) => tab.active).title, 'Cropped');
  await request('Press the video', Array(9).fill([click(130, { x: 640 })]));
  await panel.waitForFunction(() => document.querySelector('#log').lastChild.textContent.includes('so I stopped'), {
    timeout: 15_000,
  });
  assert.match(received[1].results[0].text, /no button, link or field/);
  assert.ok(received[1].results[0].image.data !== received[2].results[0].image.data, 'the video kept moving');
  assert.ok(received.length <= 6, `it took ${received.length} turns to stop`);
  await page.goto(home);

  // Parts of the page from another site work the same way, passwords and CAPTCHAs included.
  await request('Inside the frames', [
    [click(420)],
    [click(460)],
    [click(560)],
    [click(500), { type: 'type', text: 'x' }],
    [click(420, { x: 400 })],
  ]);
  await finished();
  assert.deepEqual(received.slice(1).flatMap(statuses), ['ok', 'ok', 'ok', 'ok', 'error', 'error']);
  assert.match(received[4].results[1].text, /Passwords/);
  assert.match(received[5].results[0].text, /CAPTCHA/);

  // A new task, which keeps working in its own tab while another is in front, and stops when told.
  await panel.click('#new-task');
  await panel.waitForSelector('#new-task[hidden]');
  await page.bringToFront();
  await request('Wait here', [[{ type: 'screenshot' }], [{ type: 'wait', seconds: 30 }]]);
  await panel.waitForFunction(() => document.querySelector('#log').textContent.includes('Waiting'), {
    timeout: 10_000,
  });
  await panel.click('#stop');
  await panel.waitForFunction(() => document.querySelector('#log').textContent.includes('Stopped'), { timeout: 5_000 });

  await request('In the background', [[{ type: 'wait', seconds: 2 }], [{ type: 'screenshot' }]]);
  await panel.waitForFunction(() => document.querySelector('#log').lastChild.textContent === 'Waiting', {
    timeout: 10_000,
  });
  const other = await browser.newPage();
  await other.bringToFront();
  await finished();
  assert.deepEqual(
    statuses(received[2]),
    ['ok'],
    `a tab behind another one can be seen: ${received[2].results[0].text}`,
  );

  // It finds a tab the user has open, which this new task has not used, and works there.
  await panel.click('#new-task');
  await panel.waitForSelector('#new-task[hidden]');
  const inbox = await browser.newPage();
  await inbox.goto(`${home}?private=1`);
  await inbox.evaluate(() => (document.title = 'My inbox'));
  await page.bringToFront();
  const isInbox = (tab) => tab.title === 'My inbox';
  await request('Look in my inbox', [
    [{ type: 'list_tabs' }],
    (input) => [{ type: 'switch_tab', tabId: input.results[0].tabs.find(isInbox).id }],
    [click(60), { type: 'type', text: 'Cy' }],
  ]);
  await finished();
  assert.ok(!received[0].tabs.some(isInbox), 'other tabs are not sent unasked');
  assert.equal(`${received[1].results[0].tabs.find(isInbox).url}/`, home, 'only the site, not the address');
  assert.equal(await inbox.$eval('#name', (element) => element.value), 'Cy');

  // The next message is about the tab the user has gone to.
  await other.goto(home);
  await other.evaluate(() => (document.title = 'The other tab'));
  await other.bringToFront();
  await request('And here', [[click(60), { type: 'type', text: 'Bea' }]]);
  await finished();
  assert.equal(received[0].tabs.find((tab) => tab.active).title, 'The other tab');
  assert.ok(received[0].image, 'with a picture of it');
  assert.equal(await other.$eval('#name', (element) => element.value), 'Bea');

  // By voice: a scripted ear and mouth stand in for Chrome's, which need a microphone and the network.
  await panel.click('#new-task');
  await panel.waitForSelector('#new-task[hidden]');
  await page.bringToFront();
  await browser.defaultBrowserContext().overridePermissions(`chrome-extension://${id}`, ['microphone']);
  await panel.evaluate(() => {
    window.spoken = [];
    window.webkitSpeechRecognition = class {
      start() {
        window.ear = this;
      }
      abort() {
        this.onend();
      }
      hear(transcript) {
        this.onresult({ results: [Object.assign([{ transcript }], { isFinal: true })] });
        this.onend();
      }
    };
    speechSynthesis.speak = (utterance) => {
      window.spoken.push(utterance.text);
      setTimeout(() => utterance.onend());
    };
  });
  script = [[click(120, { confirm: 'it is risky' })], [{ type: 'wait', seconds: 30 }]];
  received.length = 0;
  await panel.click('#voice');
  await panel.waitForSelector('#voice[data-state="listening"]');
  await panel.evaluate(() => window.ear.hear('press send'));
  await approval();
  assert.equal(received[0].message, 'press send');
  assert.match(await panel.evaluate(() => window.spoken.at(-1)), /your OK.*risky/);
  await panel.click('#allow');
  await panel.waitForFunction(() => document.querySelector('#log').lastChild.textContent === 'Waiting', {
    timeout: 10_000,
  });
  await panel.evaluate(() => window.ear.hear('Stop.'));
  await panel.waitForSelector('#message:enabled');
  await panel.evaluate(() => window.ear.hear('stop listening'));
  await panel.waitForSelector('#voice[data-state="off"]');

  // The first press puts it on top of everything, at the size it has: here the small bar.
  await panel.click('#shrink');
  await panel.waitForSelector('#shell.shell-shrunk');
  await panel.evaluate(() => delete documentPictureInPicture.requestWindow);
  const before = new Set(browser.targets());
  await panel.click('#voice');
  await panel.waitForSelector('#away:not([hidden])');
  const floating = await (await browser.waitForTarget((t) => t.type() === 'page' && !before.has(t))).page();
  await floating.waitForSelector('#voice[data-state="listening"]');
  // Chrome's strip about debugging is in this window too by now, and the bar makes room for it.
  const isBar = () => floating.waitForFunction(() => innerHeight >= 50 && innerHeight <= 80, { timeout: 5_000 });
  await isBar();
  assert.equal(await pageWidth(), widthBefore, 'the page keeps its width');
  const homeState = () => panel.evaluate(async () => (await chrome.windows.getCurrent()).state);
  assert.equal(await homeState(), 'minimized');
  await pressIcon();
  assert.equal(await homeState(), 'minimized', 'the icon does not bring back the empty window');
  // Puppeteer's own click does not know elements that came from another document.
  const press = async (selector) => {
    const { x, y, width, height } = await floating.$eval(selector, (element) =>
      element.getBoundingClientRect().toJSON(),
    );
    await floating.mouse.click(x + width / 2, y + height / 2);
  };
  await press('#voice');
  await press('#shrink');
  await floating.waitForFunction(() => innerHeight > 400, { timeout: 5_000 });
  await page.bringToFront();
  await page.evaluate(() => (document.querySelector('#name').value = ''));
  script = [[click(60), { type: 'type', text: 'Dee' }], [{ type: 'wait', seconds: 30 }]];
  received.length = 0;
  await press('#message');
  await floating.keyboard.type('From the floating window');
  await press('#send');
  await floating.waitForFunction(() => document.querySelector('#now').textContent === 'Waiting', { timeout: 15_000 });
  assert.equal(await page.$eval('#name', (element) => element.value), 'Dee');
  if (process.env.SCREENSHOT) await floating.screenshot({ path: `${process.env.SCREENSHOT}-floating.png` });
  await press('#shrink');
  await floating.waitForSelector('#shell.shell-shrunk');
  await isBar();
  const shown = (selector) => floating.$eval(selector, (element) => element.checkVisibility());
  for (const selector of ['#voice', '#now', '#stop', '#shrink']) assert.ok(await shown(selector), selector);
  for (const selector of ['#message', '#send', '#log']) assert.ok(!(await shown(selector)), selector);
  if (process.env.SCREENSHOT) await floating.screenshot({ path: `${process.env.SCREENSHOT}-shrunk.png` });
  await press('#stop');
  await floating.waitForFunction(() => document.querySelector('#now').textContent === 'Ready', { timeout: 5_000 });
  await press('#shrink');
  assert.ok(await shown('#message'));
  await floating.evaluate(() => window.close());
  await panel.waitForSelector('#away[hidden]');
  assert.ok(await panel.$('#shell #message'), 'closing it brings everything back to the window');

  console.log('The extension works in Chrome', await browser.version());
} finally {
  await browser.close();
  api.close();
  site.close();
  rmSync(folder, { recursive: true, force: true });
  rmSync(extensionPath, { recursive: true });
}
