// One engine in one worker. Message in: {id, input}; out: {id, ok, meta, frames?} or {id, ok: false, error}.
let engine = null;
async function load() {
  const bytes = await (await fetch('engine.wasm')).arrayBuffer();
  return (await WebAssembly.instantiate(bytes, {})).instance.exports;
}
onmessage = async (e) => {
  const { id, input } = e.data;
  try {
    engine ??= load();
    const w = await engine;
    const b = new TextEncoder().encode(JSON.stringify(input));
    const p = w.alloc(b.length);
    new Uint8Array(w.memory.buffer).set(b, p);
    const ok = w.run(p, b.length);
    const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer, w.out(0), w.out(1))));
    if (!ok) throw new Error(meta.error);
    const frames = new Int16Array(w.memory.buffer, w.out(2), w.out(3)).slice();
    postMessage({ id, ok: true, meta, frames }, [frames.buffer]);
  } catch (err) {
    engine = null; // a trapped engine is thrown away
    postMessage({ id, ok: false, error: String(err.message || err) });
  }
};
