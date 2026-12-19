// What it leaves to the user, whatever the model says. Everything else goes ahead: their request is the go-ahead.

/** Why this can't be typed here, or null. `kind` is what inspect.js found in focus. */
export const refuseTyping = (kind) =>
  kind === 'secret'
    ? 'Passwords and card numbers are for the user to type. Ask them to fill this in, then go on.'
    : null;

/** Why this can't be pressed, or null. `kind` is what inspect.js found there. */
export const refusePressing = (kind) =>
  kind === 'captcha' ? 'A CAPTCHA is for the user to do. Ask them to, then go on.' : null;
