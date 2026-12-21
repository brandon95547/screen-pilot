# 2. Gemini 3.5 Flash-Lite by default, and few tokens per step

## Context

Every step sends the model a picture of the page, so the cost of a task is mostly pictures. The app has to be cheap to run without doing the job worse.

## Choice

- **Gemini 3.5 Flash-Lite** ($0.30 per million tokens in, $2.50 out, December 2026). Gemini 3.8 Flash costs more and doubles on January 1, 2027. Gemini 3.1 Flash-Lite is cheaper but has no computer use.
- **Only the newest picture is sent.** The words of earlier steps stay in the history; their pictures do not. Otherwise each picture is paid for again at every later step.
- **No picture when nothing on screen can have changed:** after a turn that only read documents or wrote in the company's pages. The model can ask for one.
- **Medium picture detail:** about 540 tokens instead of 1,080.
- **Low thinking.**
- **Few steps.** Every step sends the instructions, the tools and a picture again, about 1,200 tokens. The model is told to do steps together when it can already see what they need, and to go straight to search results. How much this saves has not been measured.
- **Short addresses.** The long tail of tracking is cut from an address, since it stays in the history.
- **Nothing is stored at Google for later** (`store: false`); the local server keeps the conversation.

Claude keeps its whole history, pictures included: it needs the history unchanged, and reads it from its cache at a low price.

## Measured

On a made-up inbox of 30 rows with 13 px text, 18 targets (rows, 14 px checkboxes, small buttons) were each clicked once per setting. Every setting, from low to high detail and from minimal to medium thinking, hit 18 of 18. Medium detail with low thinking leaves a margin for harder pages.

A whole task (find an email, read it, write back) took 6 steps, 18 seconds and about $0.003.

## What Google's docs do not say

- The result of an action must carry a PNG (if it carries a picture) and the page's address, or the request is refused.
- The consent for a step Gemini flags goes in the result's JSON text, as `safety_acknowledgement`.
