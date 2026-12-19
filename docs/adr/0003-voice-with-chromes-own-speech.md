# 3. Voice with Chrome's own speech recognition and voice

## Context

Talking should work as well as typing, and cost next to nothing.

## Choice

- **Chrome's built-in speech recognition and speaking voice.** Both are free and need no dependency. Chrome normally sends the audio to Google to turn it into words, and the voice is plainer than a paid one. Only `extension/voice/` would change to use another service.
- **It takes turns.** While it speaks it listens only for “stop talking”, so it cannot answer itself. That cuts the answer short and gives the user the turn.
- **Spoken words go through the message box,** so a spoken task and a typed one are the same thing from there on.
- **Approvals stay a click.** A misheard word must not send or buy anything. Saying "stop" does stop a task.
- **It turns itself off after a minute of silence,** unless a task is running, so the microphone is not left open.
- **A tab asks for the microphone the first time,** because the side panel cannot show Chrome's question.
