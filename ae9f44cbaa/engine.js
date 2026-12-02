// A small pool of engine workers: play(input) for one match, queue order kept.
const SIZE = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
const idle = [], queue = [], waiting = new Map();
let n = 0, made = 0;

function pump() {
  while (queue.length) {
    let w = idle.pop();
    if (!w) {
      if (made >= SIZE) return;
      made++;
      w = new Worker(new URL('worker.js', import.meta.url));
      w.onmessage = (e) => {
        const { res, rej } = waiting.get(e.data.id);
        waiting.delete(e.data.id);
        idle.push(w);
        if (e.data.ok) res(e.data);
        else rej(new Error(e.data.error));
        pump();
      };
      w.onerror = (e) => { // the script itself failed: give its jobs back as errors
        for (const [id, j] of waiting) if (j.w === w) { waiting.delete(id); j.rej(new Error(e.message || 'the engine could not start')); }
        made--;
      };
    }
    const job = queue.shift();
    waiting.set(job.id, { ...job, w });
    w.postMessage({ id: job.id, input: job.input });
  }
}

export const workers = SIZE;
/** Play one match; first: true jumps the queue (the match on screen). */
export function play(input, first = false) {
  return new Promise((res, rej) => {
    const job = { id: n++, input, res, rej };
    if (first) queue.unshift(job); else queue.push(job);
    pump();
  });
}
/** Drop trial matches that have not started. */
export function clearQueue() {
  for (const j of queue.splice(0)) j.rej(new Error('dropped'));
}
