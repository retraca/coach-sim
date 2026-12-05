// Where our men really stood in a match, next to the place the whiteboard gave them. The board shows one place per
// man and moment; in a match he also supports, marks and covers, so on average he stands somewhere else, and a move
// drawn on the board is only partly taken (5 Dec: a center back drawn 6 m higher in the block stood 1 m higher, and
// the board never said so). The board draws the measured gap as a ring. No DOM.
// Own frame everywhere, as on the board: x 0 at our goal to 105, y 0 at our right touchline to 68.
import { MAX_MOVE } from './whiteboard.js';

const ST = 69;
const OUT = ['out: throw-in', 'out: goal kick', 'out: corner', 'goal', 'own goal', 'foul', 'offside', 'half-time'];
const HAS = ['pass', 'pass complete', 'interception', 'tackle won', 'loose ball won', 'shot', 'cross', 'clearance', 'kickoff'];
// the board's moments by ball height and possession, as the engine fades a drawn move between them (World::board_move)
const AT = { true: [18, 52, 85], false: [20, 52, 85] };
const IDS = { true: ['build', 'middle', 'attack'], false: ['deep', 'block', 'press'] };
const BAND = (x) => (x < 35 ? 0 : x < 70 ? 1 : 2);
/** 5 s at 30 Hz: the moments after a turnover, when a side is still turning round */
export const SETTLE = 150;

/** A man's drawn move at this ball height: full at a moment, faded in between, the way the engine does it. */
export function moveAt(drawn, x, inPoss) {
  const k = AT[inPoss], m = IDS[inPoss].map((id) => (drawn?.[id] || [0, 0]).map((v) => Math.max(-MAX_MOVE, Math.min(MAX_MOVE, v))));
  const [a, u] = x < k[1] ? [0, (x - k[0]) / (k[1] - k[0])] : [1, (x - k[1]) / (k[2] - k[1])];
  const w = Math.max(0, Math.min(1, u));
  return [0, 1].map((c) => m[a][c] + (m[a + 1][c] - m[a][c]) * w);
}

/**
 * Every half second of settled open play, until `to` or our first red card: the board phase, the ball and our eleven.
 * The first `settle` ticks after the ball changes sides are left out: the board keeps those for its own phases ("We
 * lose it", "We win it"). m = {meta, frames}; t = our team in the match (0 or 1).
 */
export function samples(m, t, to = Infinity, settle = SETTLE) {
  const { meta, frames: F } = m, half = meta.half_tick, every = meta.frame_every, last = F.length / ST - 1;
  const own = (tick, x, y) => ((tick < half) !== (t === 0) ? [105 - x, 68 - y] : [x, y]);
  const at = (tick, i) => { const p = Math.max(0, Math.min(last, Math.round(tick / every))) * ST + i * 3; return own(tick, F[p] / 100, F[p + 1] / 100); };
  const end = Math.min(to, meta.ticks - 1, ...meta.sent_off.filter(([, a]) => Math.floor(a / 11) === t).map(([tk]) => tk));
  const dead = [], hold = [];
  let since = null;
  for (const e of meta.events) {
    const n = meta.kinds[e[1]];
    if (OUT.includes(n)) since ??= e[0];
    if ((n === 'restart taken' || n === 'kickoff') && since !== null) { dead.push([since, e[0]]); since = null; }
    if (HAS.includes(n) && e[3] < 2 && (!hold.length || hold[hold.length - 1][1] !== e[3])) hold.push([e[0], e[3]]);
  }
  const out = [];
  let dk = 0, hk = 0;
  for (let tick = 0; tick < end; tick += 15) {
    while (dk < dead.length && dead[dk][1] <= tick) dk++;
    if (dk < dead.length && tick >= dead[dk][0]) continue;
    while (hk + 1 < hold.length && hold[hk + 1][0] <= tick) hk++;
    if (!hold.length || hold[hk][0] > tick || tick - hold[hk][0] < settle) continue;
    const inPoss = hold[hk][1] === t, ball = at(tick, 22);
    out.push({ inPoss, ball, id: IDS[inPoss][BAND(ball[0])], men: [...Array(11)].map((_, k) => at(tick, t * 11 + k)) });
  }
  return out;
}

/** The engine places to ask for: one per 3 m x 4 m of ball and possession (the places move little within one). */
export function looks(list) {
  const keys = new Map(), all = [], idx = [];
  for (const s of list) {
    const bx = Math.round(s.ball[0] / 3) * 3, by = Math.round(s.ball[1] / 4) * 4, key = `${+s.inPoss}|${bx}|${by}`;
    if (!keys.has(key)) {
      keys.set(key, all.length);
      all.push({ ball: [Math.max(0.5, Math.min(104.5, bx)), Math.max(0.5, Math.min(67.5, by))], poss: s.inPoss ? 0 : 1, corner: false });
    }
    idx.push(keys.get(key));
  }
  return { looks: all, idx };
}

/**
 * Each man's mean gap from his board place, by phase: {phaseId: {label: [dx, dy, n]}}. spots[k] = the engine's 22
 * places for look k (our team first, no drawing); `apart` = the board's own spreading of men who share a place, so
 * the gap is from the place the board shows him on; board = the drawing.
 */
export function offsets(list, idx, spots, labels, board, apart = (ps) => ps) {
  const out = {}, cache = new Map();
  list.forEach((s, n) => {
    const k = idx[n];
    if (!cache.has(k)) cache.set(k, apart(spots[k].slice(0, 11)));
    const base = cache.get(k), ph = (out[s.id] ??= {});
    s.men.forEach(([x, y], i) => {
      const l = labels[i], mv = moveAt(board?.[l], s.ball[0], s.inPoss), a = (ph[l] ??= [0, 0, 0]);
      a[0] += x - (base[i][0] + mv[0]);
      a[1] += y - (base[i][1] + mv[1]);
      a[2]++;
    });
  });
  for (const ph of Object.values(out)) for (const a of Object.values(ph)) { a[0] /= a[2]; a[1] /= a[2]; }
  return out;
}
