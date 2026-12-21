# 6. DeepSeek as a second cheap model

Gemini stays the default (0002). `PROVIDER` in `.env` switches.

## Context

DeepSeek-V4.1-Flash-1214 (December 14, 2026) reads pictures and is trained to operate a computer. It costs $0.15 per million tokens in and $0.60 out, and twice that at peak hours; Gemini 3.5 Flash-Lite costs $0.30 and $2.50.

## Choice

- **The mouse and keyboard are functions of our own** (`deepseek-actions.js`). DeepSeek's API has no ready-made computer tool. They have the names and inputs of Gemini's, so one table, `grid-actions.js`, translates both.
- **Positions are thousandths of the picture.** DeepSeek's guides do not say how its model points. Write-ups of its own desktop app describe thousandths, so the functions ask for those.
- **One conversation for both models** (`newest-picture.js`): only the newest picture is sent. Each model adds only its wire format.
- **Plain `fetch`, with two retries when DeepSeek is busy.** It is one endpoint, not worth a package.
- **Low thinking,** as for Gemini. Its reasoning goes back with every request, or DeepSeek refuses the next one.

## What to know

- DeepSeek's privacy policy says data is stored in China and may be used for training. It does not say clearly how that applies to the API.
- Gemini's tool also looks for hidden instructions in pages. DeepSeek's has nothing like it, so only our own instructions guard against them.

## Not measured

No live calls have been made: how well it clicks, how many steps it takes and what a task costs are unknown.
