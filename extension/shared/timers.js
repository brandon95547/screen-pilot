// Chrome all but stops the timers of a window that has been out of sight for a few minutes, which is
// where the app runs while it floats. A worker's timers keep going.

let worker = null;
let last = 0;
const waiting = new Map();

function start() {
  const started = new Worker(new URL('timer-worker.js', import.meta.url));
  started.onmessage = ({ data: id }) => {
    const run = waiting.get(id);
    waiting.delete(id);
    run?.();
  };
  return started;
}

/** Runs it after `ms`. Returns a function that cancels it. */
export function after(ms, run) {
  worker ??= start();
  const id = (last += 1);
  waiting.set(id, run);
  worker.postMessage({ id, ms });
  return () => waiting.delete(id);
}
