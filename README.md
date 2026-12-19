# Screen Pilot

A Chrome extension that lets an AI model see the page and use it as a person would: it looks at the screen, then clicks, types and scrolls. You type what you want in the side panel and watch it work.

It goes by what is on the screen, not the page's markup. The model is swappable: Gemini 3.5 Flash-Lite by default, for its price, or Claude.

## Start it

You need Node 22.12 or later and Chrome 140 or later.

1. Install the packages: `npm install`
2. Copy `.env.example` to `.env` and add a Gemini API key from [Google AI Studio](https://aistudio.google.com/). On Google's free tier, what you send may be used to improve its products; on the paid tier it is not.
3. Start the local server: `npm start`
4. In Chrome, open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose the `extension` folder.
5. Open a website, press the Screen Pilot icon, and type a task.

While a task runs, Chrome shows a bar saying that Screen Pilot is debugging the browser. That is how the extension presses real keys. **Cancel** on that bar stops the task, as **Stop** in the panel does.

## Talk to it

Press the waveform button next to the message box and speak. Your task starts when you pause, and the answers are read aloud. Say “stop talking” to cut an answer short, “stop” to stop a task, or press the button to turn the voice off. It also turns itself off after a minute of silence.

The voice is Chrome's own, so it costs nothing. Chrome sends what it hears to Google to turn it into words. The first time, a tab opens to ask for the microphone.

## What it may do

- It sees only the tabs you ask it from and the tabs it opens. Each message is about the tab you are looking at, and a running task stays in its own tab if you switch. Pictures of those tabs go to the model's provider.
- It waits for your OK before it presses anything labelled send, post, buy, delete and the like, or presses Enter in a message box. The rules are in `extension/agent/policy.js` and do not depend on the model. Gemini also flags steps of its own, and those wait for you too.
- It never types into password, card or one-time-code fields that the page marks as such. You fill those in.
- Labels can mislead: a button that is only an icon may not be recognised. Watch it on accounts that matter.

## How it is built

| Folder               | Job                                                                   |
| -------------------- | --------------------------------------------------------------------- |
| `extension/panel/`   | The side panel: the log, the message box, the approval card           |
| `extension/agent/`   | Runs a task: carries out actions, applies the approval rules          |
| `extension/voice/`   | Listens and speaks                                                    |
| `extension/browser/` | Sees and touches the tabs through Chrome's debugger                   |
| `server/`            | Holds the API key and the conversation; listens on this computer only |
| `server/providers/`  | One adapter for each model family                                     |

Imports go one way, panel → agent → browser and panel → voice, and ESLint enforces it. `docs/protocol.md` describes what the extension and the server say to each other, and `docs/adr/` records why it is built this way.

To use Claude, set `PROVIDER=claude` and `ANTHROPIC_API_KEY` in `.env`. To add another model, write an adapter like `server/providers/gemini.js` and name it in `server/providers/index.js`.

## Check it

- `npm run check` runs everything CI runs.
- `npm run test:browser` drives the real extension in your installed Chrome, in a fresh profile, with a scripted model. It costs nothing.
