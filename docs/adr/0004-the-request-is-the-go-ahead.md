# 4. The request is the go-ahead

Replaces the approval rules in 0001 and "Approvals stay a click" in 0003.

## Context

The extension asked before it pressed anything labelled send, post, buy, delete and the like. The user had already asked for the task, so the second question was in the way, and the rules also stopped harmless clicks.

## Choice

- **No approvals of our own.** What the user asks for goes ahead, sending and buying included.
- **Nothing beyond the request.** The model is told to send, post, buy, delete or agree to something only when the request calls for it, and to ask otherwise. This is an instruction, not a check in code.
- **Passwords, card numbers and CAPTCHAs stay with the user.** The code refuses these. A code sent by email it may fetch from the user's open email.
- **It may go to the user's other open tabs** when the request needs one. The model gets their names and sites only when it asks for the list, not with every step.
- **Gemini's own confirmations are switched off** with its `disabled_safety_policies` setting. Google says it may still flag a step now and then. That step waits for the user, as its documentation requires.

## Result

Tasks run through without stopping. A misheard request, or a page that misleads the model, can now do something that can't be undone. Stop, or saying "stop", ends a task.
