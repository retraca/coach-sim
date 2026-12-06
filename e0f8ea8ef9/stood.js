// Where our men really stood in a match, next to the place the whiteboard gave them. The board shows one place per
// man and moment; in a match he also supports, marks and covers, so on average he stands somewhere else, and a move
// drawn on the board is only partly taken (5 Dec: a center back drawn 6 m higher in the block stood 1 m higher, and
// the board never said so). The board draws the measured gap as a ring. No DOM.
// Own frame everywhere, as on the board: x 0 at our goal to 105, y 0 at our right touchline to 68.
import { MAX_MOVE, PHASES, moveText } from './whiteboard.js';

const ST = 69;
const OUT = ['out: throw-in', 'out: goal kick', 'out: corner', 'goal', 'own goal', 'foul', 'offside', 'half-time'];
const HAS = ['pass', 'pass complete', 'interception', 'tackle won', 'loose ball won', 'shot', 'cross', 'clearance', 'kickoff'];
const IDS = { true: ['build', 'middle', 'attack'], false: ['deep', 'block', 'press'] };
const BAND = (x) => (x < 35 ? 0 : x < 70 ? 1 : 2);
/** 5 s at 30 Hz: the moments after a turnover, when a side is still turning round */
export const SETTLE = 150;

/** A man's drawn move at this ball height, the way the engine does it (World::board_move): each moment's move holds
 * across its third and hands over to the next within 5 m either side of 35 and 70 m. */
export function moveAt(drawn, x, inPoss) {
  const m = IDS[inPoss].map((id) => (drawn?.[id] || [0, 0]).map((v) => Math.max(-MAX_MOVE, Math.min(MAX_MOVE, v))));
  const [a, u] = x < 52.5 ? [0, (x - 30) / 10] : [1, (x - 65) / 10];
  const c = Math.max(0, Math.min(1, u)), w = c * c * (3 - 2 * c);
  return [0, 1].map((k) => m[a][k] + (m[a + 1][k] - m[a][k]) * w);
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
    // the offside line as the engine keeps it (World::offside_x): their second-deepest man or the ball
    const them = [...Array(11)].map((_, k) => at(tick, (1 - t) * 11 + k)[0]).sort((a, b) => b - a);
    out.push({ inPoss, ball, line: Math.max(them[1], ball[0]), id: IDS[inPoss][BAND(ball[0])], men: [...Array(11)].map((_, k) => at(tick, t * 11 + k)) });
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

/** Where the laws and the pitch let a man stand for a place the board gave him, as the engine keeps him (anchor_at):
 *  inside 1-101 m and the touchlines (the board's own `keep`), and with the ball 0.7 m onside. A winger drawn onto the
 *  touchline is asked for the touchline, not for the grass beyond it when the ball comes to his side (v1.1 QA: 10 of
 *  his 18 m "off" were off the pitch), and a man drawn past their last line for the line. */
export function reach([x, y], s) {
  const top = Math.min(101, s.inPoss && s.line !== undefined ? s.line - 0.7 : 101);
  return [Math.max(1, Math.min(top, x)), Math.max(1.2, Math.min(66.8, y))];
}

/**
 * Each man's mean gap from his board place, by phase: {phaseId: {label: [dx, dy, n, x, y]}} (x, y: the mean place the
 * board gave him there, drawing included, where the laws let him stand: `reach`). spots[k] = the engine's 22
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
      const l = labels[i], mv = moveAt(board?.[l], s.ball[0], s.inPoss), a = (ph[l] ??= [0, 0, 0, 0, 0]);
      const q = reach([base[i][0] + mv[0], base[i][1] + mv[1]], s);
      a[0] += x - q[0];
      a[1] += y - q[1];
      a[2]++;
      a[3] += q[0];
      a[4] += q[1];
    });
  });
  for (const ph of Object.values(out)) for (const a of Object.values(ph)) for (const k of [0, 1, 3, 4]) a[k] /= a[2];
  return out;
}

/** Within this many m of the drawn place a man held it: the rings of men nobody moved sit 0.5 to 7 m off theirs. */
export const HELD = 4;
const r0 = (v) => Math.max(1, Math.round(Math.abs(v)));
/** Where he stood against the place drawn, in words: "18 m inside the touchline you drew him on", "9 m deeper and 5 m
 *  nearer the middle than you drew him". gap = [dx, dy] (own frame), at = the drawn place. */
export function gapText([dx, dy], [, y]) {
  const d = Math.hypot(dx, dy);
  if (Math.round(d) <= HELD) return `He stood within ${r0(d)} m of it`;
  const along = Math.abs(dx) >= 2.5 ? `${r0(dx)} m ${dx > 0 ? 'higher' : 'deeper'}` : '';
  if (Math.abs(dy) < 2.5) return `He stood ${along} than you drew him`;
  const inward = Math.abs(y + dy - 34) < Math.abs(y - 34);
  // drawn by a touchline and pulled in from it: say so (the v1.1 QA's winger drawn on it stood 18 m inside)
  if ((y < 8 || y > 60) && inward) return `He stood ${r0(dy)} m inside the touchline you drew him on${along ? `, and ${along} than you drew him` : ''}`;
  const across = Math.abs(y - 34) < 6 ? `${r0(dy)} m to our ${dy > 0 ? 'left' : 'right'}` : `${r0(dy)} m ${inward ? 'nearer the middle' : 'wider'}`;
  return `He stood ${[along, across].filter(Boolean).join(' and ')} than you drew him`;
}

/** The whiteboard against a match: one row for each man and moment drawn, in the board's order of moments.
 *  off = offsets() above (null: too little settled play to measure), board = the drawing, nameOf(label).
 *  {label, ph, said, gap, held (true, false, or null when he was seen there under 30 s), text}. */
export function boardRows(off, board, nameOf) {
  const out = [];
  for (const ph of PHASES.filter((p) => p.move !== undefined)) {
    for (const [l, b] of Object.entries(board || {})) {
      if (!b[ph.id]) continue;
      const a = off?.[ph.id]?.[l], said = `${nameOf(l)}, ${ph.group.toLowerCase()}, ${ph.name.toLowerCase()}: ${moveText(b[ph.id])}`;
      if (!a || a[2] < 60) { out.push({ label: l, ph: ph.id, said, gap: null, held: null, text: 'The match was in that moment too little to tell where he stood (under 30 seconds of settled play).' }); continue; }
      const gap = Math.hypot(a[0], a[1]), mins = Math.round(a[2] / 120);
      out.push({ label: l, ph: ph.id, said, gap, held: Math.round(gap) <= HELD, text: `${gapText([a[0], a[1]], [a[3], a[4]])}, on average over ${mins < 1 ? 'under a minute' : `${mins} minute${mins === 1 ? '' : 's'}`} of play there.` });
    }
  }
  return out;
}
