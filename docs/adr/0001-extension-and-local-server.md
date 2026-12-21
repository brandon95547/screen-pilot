# 1. A Chrome extension with a local server

The approval rules described here were removed by 0004.

## Context

The goal is an AI that sees the screen and uses websites as a person does, with a model of our choosing.

## Choice

- **A Chrome extension, not a browser of our own or a desktop app.** It works in the browser the user is already signed in to. It cannot reach other apps; a desktop app could take over `extension/browser/`'s part later and keep the server.
- **Chrome's debugger for input and pictures.** It gives real mouse and keyboard events, which sites treat like a person's. The cost is Chrome's bar saying the browser is being debugged.
- **Sight only.** The model's page-markup tools are switched off. The extension reads the one element about to be pressed, for the approval rules, and that stays on the computer.
- **Drop-down lists are the one exception to sight.** Chrome draws a `<select>`'s options outside the page, so no picture shows them. The model gets them as words, and chooses by typing one.
- **A picture after each group of actions, not live video.** Claude takes images. A model with a live video connection would need another way in than the turn-based protocol.
- **A local server holds the key and the conversation.** The extension never sees the key, and knows only our own actions, so changing the model changes one file.
- **The Messages API with our own loop.** Claude's browser tools are not available in Managed Agents, and the loop has to pause for the user's approval.
- **The task runs in the panel's page.** Chrome shuts down an idle background worker; a page stays awake while it is open. The panel was the side panel at first, and is now a floating window (0005).

## Result

One command to start the server, no build step, and approvals that hold whatever the model says.
