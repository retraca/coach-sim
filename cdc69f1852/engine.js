// A small pool of engine workers: play(input) for one match, queue order kept.
const SIZE = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
const idle = [], queue = [], waiting = new Map();
let n = 0, made = 0, reserve = 0;

function pump() {
  while (queue.length) {
    // trial matches played ahead in the background leave a worker for the page's own asks (the whiteboard's places)
    if (!queue[0].first && made - idle.length >= SIZE - reserve) return;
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
    const job = { id: n++, input, first, res, rej };
    if (first) queue.unshift(job); else queue.push(job);
    pump();
  });
}
/** Trial matches in the background (on) keep one worker free; off when the coach is waiting on them. */
export function background(on) {
  reserve = on && SIZE > 1 ? 1 : 0;
  pump();
}
/** Drop trial matches that have not started; the page's own asks stay. */
export function clearQueue() {
  for (let k = queue.length - 1; k >= 0; k--) if (!queue[k].first) queue.splice(k, 1)[0].rej(new Error('dropped'));
}
