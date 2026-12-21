# 8. A short work log

## Context

Each request starts a new conversation, so the model knows nothing of earlier work for the company. Giving it past conversations would cost tokens at every step, and more each week.

## Choice

- **One line per job.** The model calls `log_work` when a company job is done, and the server adds the line and the date (`server/work-log.js`).
- **Only the newest 25 stay in `Work log.md`.** The server moves the rest to an archive the model is not told to read, so the log costs the same to read in a year as today.
- **It reads the log only when a job needs it.** The company's own START HERE page says when. Nothing is sent by itself.
- **The server writes it, in that one place.** The only other page the model can change is the list of published videos (`docs/adr/0009`). An entry is kept to one line of 300 characters, because a page could trick the model into writing something there that a later task would read.

## Limits

- The log is a memory, not proof. Which videos are on a site is kept in its own list (`docs/adr/0009`).
- A job that fails before its last step may leave no line.
