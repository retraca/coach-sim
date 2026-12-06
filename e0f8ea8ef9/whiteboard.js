// The coach's whiteboard: one drawing for each phase of the game. Where everyone stands comes from the engine itself
// (World::spots), the arrows come from what you ask. You can move your men; the move goes to the engine with the team.
// Own frame everywhere: x 0 at our goal to 105, y 0 at our right touchline to 68.

import { answerText, askOf } from './asks.js';

/** The phases. `move`: the place of the six the engine keeps for it (TeamSetup.board); `from`: the 75 m of pitch shown. */
export const PHASES = [
  { id: 'build', group: 'With the ball', name: 'Build up', move: 0, ball: [18, 34], poss: 0, from: -2, asks: ['goal_kicks', 'exit'] },
  { id: 'middle', group: 'With the ball', name: 'Middle', move: 1, ball: [52, 34], poss: 0, from: 20, asks: ['touchline', 'touches'] },
  { id: 'attack', group: 'With the ball', name: 'Last third', move: 2, ball: [85, 12], poss: 0, from: 32, asks: ['wide_ball', 'box', 'stay_back', 'shots'] },
  { id: 'lost', group: 'We lose it', name: 'We lose it', tab: 'First seconds', ball: [62, 30], poss: 1, from: 14, asks: ['lost', 'foul'] },
  { id: 'press', group: 'Without it', name: 'Their third', move: 5, ball: [85, 34], poss: 1, from: 32, asks: ['meet', 'cue', 'line', 'jump', 'six', 'free'] },
  { id: 'block', group: 'Without it', name: 'Middle', move: 4, ball: [52, 34], poss: 1, from: 8, asks: ['block', 'show', 'marking', 'duel'] },
  { id: 'deep', group: 'Without it', name: 'Our third', move: 3, ball: [20, 34], poss: 1, from: -2, asks: ['stay_up'] },
  { id: 'won', group: 'We win it', name: 'We win it', tab: 'First pass', ball: [38, 30], poss: 0, from: 12, asks: ['won'] },
  { id: 'corner', group: 'Corners', name: 'Ours', ball: [105, 0], poss: 0, corner: true, from: 32, asks: ['corners'] },
  { id: 'their_corner', group: 'Corners', name: 'Theirs', ball: [0, 68], poss: 1, corner: true, from: -2, asks: ['their_corners'] },
];
export const phaseOf = (askId) => PHASES.find((p) => p.asks.includes(askId));
const SPAN = 75, W = 68, L = 105;
/** The most a man can be moved each way, in m: the engine clamps a move to the same (world.rs, `board`). */
export const MAX_MOVE = 40;

/** The engine's six moves for each man, in slot order; undefined when nobody is moved. */
export function boardSetup(labels, board) {
  if (!board || !Object.keys(board).length) return undefined;
  const ids = PHASES.filter((p) => p.move !== undefined).sort((a, b) => a.move - b.move).map((p) => p.id);
  return labels.map((l) => ids.map((id) => board[l]?.[id] ?? [0, 0]));
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near = (list, p, n = 1) => [...list].sort((a, b) => dist(a.at, p) - dist(b.at, p)).slice(0, n);

/**
 * What to draw for a phase. me, them: [{label, role, at, k}] in slot order; plan: the answers; instr: {label: duty}.
 * Returns marks: run, pass, carry (from, to, theirs), line (x), bar, zone (x, y, w, h), arc (r), ring (at), tie (from, to), text.
 */
export function marks(ph, { me, them, ball, plan, instr = {} }) {
  const out = [], a = (id) => plan[askOf(id).k] || 0;
  const put = (kind, o) => out.push({ kind, ...o });
  const run = (m, to) => m && put('run', { from: m.at, to });
  const pass = (from, to, theirs) => put('pass', { from, to, theirs });
  const ring = (m, text) => m && put('ring', { at: m.at, text });
  const is = (...r) => me.filter((m) => r.includes(m.role)), st = is('ST'), wide = is('RW', 'LW'), fb = is('RB', 'LB'), cb = is('RCB', 'LCB'), dm = is('DM'), eight = is('RCM', 'LCM');
  const theirs = (...r) => them.filter((m) => r.includes(m.role));
  const side = ball[1] < 34 ? -1 : 1, onSide = (m) => (m.at[1] - 34) * side > 0;
  const gk = me[0], out10 = me.slice(1), b0 = near(cb, ball)[0];
  const up = (m, d) => [Math.min(102, m.at[0] + d), m.at[1]];
  const on = (id) => ph.id === id;

  if (on('build')) {
    if (a('goal_kicks') === 1) for (const m of near(cb, gk.at, 2)) pass(gk.at, m.at);
    if (a('goal_kicks') === 2 && st[0]) { pass(gk.at, st[0].at); for (const m of near([...eight, ...dm], st[0].at, 2)) run(m, [m.at[0] + 0.5 * (st[0].at[0] - m.at[0]), m.at[1] + 0.4 * (st[0].at[1] - m.at[1])]); }
    const ex = a('exit'), c = cb[0] && near(cb, [cb[0].at[0], 20])[0];
    if (ex === 1 && c) { const d = near(dm.length ? dm : eight, c.at)[0], e = near(eight.concat(st).filter((m) => m !== d), [d.at[0] + 18, 34])[0]; pass(c.at, d.at); if (e) pass(d.at, e.at); }
    if (ex === 2 && c) { const f = near(fb, c.at)[0], w = f && near(wide, f.at)[0]; if (f) { pass(c.at, f.at); if (w) { pass(f.at, w.at); run(w, up(w, 9)); } } }
    if (ex === 3 && c) { const s = st[0] ?? wide[0], back = Math.max(...them.slice(1).map((m) => m.at[0])); if (s) { const to = [Math.min(98, back + 9), s.at[1] - 6]; run(s, to); pass(c.at, to); for (const w of wide) run(w, [Math.min(98, back + 5), w.at[1]]); } }
  }
  if (on('middle') || on('attack')) {
    const t = a('touchline');
    for (const m of t === 1 ? wide : t === 2 ? fb : []) put('bar', { x: m.at[0], y: m.at[1] < 34 ? 1 : 67 });
    for (const m of t === 1 ? fb : t === 2 ? wide : []) run(m, [m.at[0] + 6, 34 + (m.at[1] - 34) * 0.55]);
  }
  if (on('middle')) {
    const car = near(out10, ball)[0];
    if (a('touches') === 2) put('carry', { from: ball, to: [ball[0] + 13, ball[1] + 3] });
    if (a('touches') === 1) { const n = near(out10.filter((m) => m !== car), ball, 2); pass(ball, n[0].at); if (n[1]) pass(n[0].at, n[1].at); }
  }
  if (on('attack')) {
    const ns = side, spot = (x, k) => [x, 34 + ns * k];
    if (a('wide_ball') === 1) pass(ball, spot(96, 1));
    if (a('wide_ball') === 2) { put('carry', { from: ball, to: spot(102.5, 22) }); pass(spot(102.5, 22), spot(93, 4)); }
    if (a('wide_ball') === 3) { const m = near(out10.filter((x) => x.at[0] < ball[0] - 4), ball)[0]; if (m) pass(ball, m.at); }
    const far = (l) => l.filter((m) => !onSide(m)), nr = (l) => l.filter(onSide);
    const order = [[st[0], 97.5, 3], [far(wide)[0], 96, -5.5], [far(eight)[0] ?? eight[0], 92.5, -1.5], [nr(eight)[0] ?? dm.find((m) => m !== dm[0]), 90.5, 6], [far(fb)[0], 93, -9]];
    for (const [m, x, k] of order.slice(0, a('box'))) run(m, spot(x, k));
    const s = a('stay_back');
    for (const m of s ? [...cb, ...(s === 1 ? dm.slice(0, 1) : s === 2 ? far(fb) : fb)] : []) ring(m, 'stays');
    if (a('shots') === 1) put('zone', { x: 88.5, y: 13.84, w: 16.5, h: 40.32 });
    if (a('shots') > 1) put('arc', { r: a('shots') === 2 ? 20 : 30 });
  }
  if (on('lost')) {
    const v = a('lost'), hunters = near(out10, ball, 4);
    if (v === 1 || v === 2) for (const m of hunters) run(m, [ball[0] + (m.at[0] - ball[0]) * 0.2, ball[1] + (m.at[1] - ball[1]) * 0.2]);
    if (v === 2) put('line', { x: 52.5, text: 'Below this line, get behind the ball', red: true });
    if (v === 3) for (const m of out10.filter((x) => x.at[0] > ball[0] - 16)) run(m, [Math.max(8, Math.min(m.at[0] - 9, ball[0] - 10)), 34 + (m.at[1] - 34) * 0.8]);
    if (a('foul')) { const m = near([...eight, ...dm], ball)[0]; ring(m, 'stop it'); }
  }
  if (ph.poss === 1 && !ph.corner) {
    const meet = [0, 88, 72, 52.5, 45, 37][a('meet')], back = [0, 50, 46, 43][a('line')], w = [0, 30, 36, 42][a('block')];
    if (meet && !on('lost') && !on('deep')) put('line', { x: meet, text: 'We meet them here', red: true });
    if (back && on('press')) put('line', { x: back, text: 'Back line' });
    if (w && (on('block') || on('deep'))) { const xs = out10.map((m) => m.at[0]).sort((p, q) => p - q).slice(0, 8); put('zone', { x: Math.min(...xs) - 2, y: 34 + (ball[1] - 34) * 0.4 - w / 2, w: Math.max(...xs) - Math.min(...xs) + 4, h: w }); }
    for (const [l, v] of Object.entries(instr)) {
      const m = me.find((x) => x.label === l);
      if (m && v.startsWith('mark:') && them[+v.slice(5)]) put('tie', { from: m.at, to: them[+v.slice(5)].at });
    }
  }
  if (on('press')) {
    const tcb = near(theirs('RCB', 'LCB'), [85, 20])[0], tfb = tcb && near(theirs('RB', 'LB'), tcb.at)[0], tdm = near(theirs('DM'), [70, 34])[0];
    if (a('cue') === 1 && tdm && tcb) { pass(tdm.at, tcb.at, true); run(near(st.concat(wide), tcb.at)[0], tcb.at); }
    if (a('cue') === 2 && tcb && tfb) { pass(tcb.at, tfb.at, true); run(near(wide.concat(eight), tfb.at)[0], tfb.at); }
    if (a('jump') && tcb && tfb) { pass(tcb.at, tfb.at, true); run(near(wide.length ? wide : fb, tfb.at)[0], tfb.at); }
    if (a('six') && tdm) run(near(st.concat(eight), tdm.at)[0], tdm.at);
    if (a('free') && them[a('free')]) put('ring', { at: them[a('free')].at, text: 'leave him' });
  }
  if (on('block')) {
    const first = near(out10, ball)[0], s = a('show');
    if (s) { run(first, [ball[0] - 2, ball[1] + (s === 1 ? 3 : -3) * -side]); put('carry', { from: ball, to: [ball[0] - 6, s === 1 ? ball[1] + side * 22 : ball[1] - side * 10], theirs: true }); }
    if (a('marking')) {
      const free = new Set(out10);
      for (const t of them.slice(1)) {
        if (a('marking') === 2 && t.at[0] < 52.5) continue;
        const m = near([...free], t.at)[0];
        if (m) { free.delete(m); put('tie', { from: m.at, to: t.at }); }
      }
    }
    if (a('duel')) ring(first, a('duel') === 1 ? 'win it' : 'hold them up');
  }
  if (on('deep')) {
    const v = a('stay_up');
    if (v === 1) for (const m of [...st, ...wide]) run(m, [Math.max(16, m.at[0] - 7), 34 + (m.at[1] - 34) * 0.8]);
    for (const m of v === 2 ? st : v === 3 ? [...st, ...wide] : []) ring(m, 'stays up');
  }
  if (on('won')) {
    const v = a('won'), fwd = near([...st, ...wide], [ball[0] + 30, 34], 3);
    if (v === 1 || v === 3) { if (fwd[0]) { for (const m of fwd) run(m, up(m, 13)); pass(ball, up(fwd[0], 9)); } }
    if (v === 2) { const n = near(out10.filter((m) => m.at[0] < ball[0] + 6 && dist(m.at, ball) > 3), ball, 2); for (const m of n) pass(ball, m.at); }
    if (v === 3) put('line', { x: 52.5, text: 'Won below this line: keep it', red: true });
  }
  if (on('corner')) {
    const v = a('corners');
    if (v === 1) { const m = near(out10.filter((x) => dist(x.at, ball) > 1), ball)[0]; if (m) pass(ball, m.at); }
    if (v === 2) pass(ball, [100.5, 29.5]);
    if (v === 3) pass(ball, [99.5, 40]);
  }
  if (on('their_corner') && a('their_corners') > 1) for (const m of near(out10, [60, 34], a('their_corners') - 1)) ring(m, 'stays up');

  // one man, one job
  for (const [l, v] of Object.entries(instr)) {
    const m = me.find((x) => x.label === l), s = m && (m.at[1] < 34 ? -1 : 1);
    if (!m || ph.corner) continue;
    const mid = on('middle') || on('attack');
    if (v === 'Overlap' && mid) run(m, [Math.min(101, m.at[0] + 14), 34 + s * 31]);
    if (v === 'Invert' && mid) run(m, [m.at[0] + 5, 34 + s * 9]);
    if (v === 'HugLine' && mid) put('bar', { x: m.at[0], y: s < 0 ? 1 : 67 });
    if (v === 'CutInside' && on('attack')) run(m, [Math.min(96, m.at[0] + 8), 34 + s * 8]);
    if (v === 'RunInBehind' && (mid || on('build'))) run(m, [Math.min(98, m.at[0] + 12), m.at[1]]);
    if (v === 'DropDeep' && (mid || on('build'))) run(m, [m.at[0] - 9, m.at[1]]);
    if (v === 'GetInBox' && on('attack')) run(m, [93, 34 + s * 4]);
    if ((v === 'StayBack' || v === 'StayBehind' || v === 'Screen') && mid) ring(m, 'stays');
    if (v === 'HoldLine' && (on('block') || on('press'))) ring(m, 'holds the line');
    if (v === 'Follow' && on('block')) { const t = near(theirs('ST'), m.at)[0]; if (t) put('tie', { from: m.at, to: t.at }); }
    if (v === 'Track' && (on('block') || on('deep'))) { const t = near(theirs('RB', 'LB'), m.at)[0]; if (t) put('tie', { from: m.at, to: t.at }); }
    if (v === 'OnTheirSix' && (on('press') || on('block'))) { const t = near(theirs('DM'), m.at)[0]; if (t) run(m, t.at); }
  }
  return out;
}

/** What the drawing says, in words: the asks, the jobs and the men moved in this phase. */
export function words(ph, { plan, instr, board, nameOf, theirName }) {
  const say = ph.asks.map((id) => askOf(id)).filter((a) => plan[a.k]).map((a) => `${a.ask}: ${answerText(a, plan[a.k], theirName).toLowerCase()}`);
  const moved = Object.entries(board || {}).filter(([, b]) => b[ph.id]).map(([l, b]) => `${nameOf(l)}: ${moveText(b[ph.id], l)}`);
  return { say, moved };
}
/** "6 m higher, 4 m to the left". */
export function moveText(d) {
  const [dx, dy] = d.map((v) => Math.max(-MAX_MOVE, Math.min(MAX_MOVE, v))), p = [];
  if (Math.abs(dx) >= 0.5) p.push(`${Math.round(Math.abs(dx))} m ${dx > 0 ? 'higher' : 'deeper'}`);
  if (Math.abs(dy) >= 0.5) p.push(`${Math.round(Math.abs(dy))} m ${dy > 0 ? 'to our left' : 'to our right'}`);
  return p.join(', ') || 'a touch';
}
/**
 * What the engine cannot give a man drawn to `at` on this tab, in the board's words ('' when it can). spots: the tab's
 * 22 places (theirs from 11), ball: the tab's ball, d: his move on this tab, drawn: his moves on the other tabs. With the
 * ball nobody stands offside on purpose: past their last man he waits on the line (World::offside_x); nobody stands off
 * the pitch (anchor_core keeps 1-101 m and the touchlines), and the move is one for the whole third, so a man drawn onto
 * the touchline stays on it as the shape shifts. And a move is for its third: he makes it when the ball comes in, so a
 * long one from his place in the next third takes seconds (a center back drawn 40 m up stood 24 m short in the first
 * 2 s and on the line after 8 s; a winger drawn 23 m out 10 m inside, then 2 m; E, 6 Dec).
 */
export function limitText(ph, at, spots, ball, d = [0, 0], drawn = {}) {
  if (ph.move === undefined) return '';
  const them = spots.slice(11).map((p) => p[0]).sort((a, b) => b - a), line = Math.max(them[1], ball[0]), out = [];
  if (ph.poss === 0 && at[0] > line - 0.4) out.push('Past their last man he would be offside: he waits on the line.');
  else if (at[0] >= 100.5) out.push('He goes as far as their goal line.');
  else if (at[1] <= 1.6 || at[1] >= 66.4) out.push('He stays on the touchline as the ball moves, never past it.');
  const mid = ph.move - (ph.move % 3) + 1, near = ph.move === mid ? [mid - 1, mid + 1] : [mid];
  const far = near.map((k) => { const o = PHASES.find((p) => p.move === k), m = (drawn?.[o.id] || [0, 0]).map((v) => Math.max(-MAX_MOVE, Math.min(MAX_MOVE, v))); return [Math.hypot(d[0] - m[0], d[1] - m[1]), o]; }).sort((a, b) => b[0] - a[0])[0];
  if (far[0] >= 15) out.push(`${Math.round(far[0])} m from his place in "${far[1].name}": he gets there a few seconds after the ball.`);
  return out.join(' ');
}
export const phaseCount = (ph, plan, board) => ph.asks.filter((id) => plan[askOf(id).k]).length + Object.values(board || {}).filter((b) => b[ph.id]).length;

// ---------- drawing ----------
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, at = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...kids); return e; };
const f1 = (n) => n.toFixed(2);

/**
 * Draw a phase into an svg and make our men (and the ball, sideways) movable.
 * spots: 22 places from the engine, ours first. onmove(label, [dx, dy] or null), onball(y), say(text, label): the board's line for the man being dragged ('' for none).
 */
export function drawBoard(svg, ph, { spots, me, them, board, plan, instr, ball, onmove, onball, selected, onselect, stood, say }) {
  const X = (y) => W - y, Y = (x) => ph.from + SPAN - x;
  const keep = (x, y) => [Math.max(1, Math.min(101, x)), Math.max(1.2, Math.min(66.8, y))];
  svg.setAttribute('viewBox', `-1 -1 ${W + 2} ${SPAN + 2}`);
  const g = el('g'), under = el('g'), inkG = el('g'), men = el('g'), notes = el('g', { 'pointer-events': 'none' });
  svg.replaceChildren(defs(), g, under, inkG, men, notes);

  // the pitch
  const line = (d) => g.append(el('path', { d, class: 'wl' }));
  const rect = (x, y, w, h) => line(`M${X(y)} ${Y(x)}H${X(y + h)}V${Y(x + w)}H${X(y)}Z`);
  rect(0, 0, L, W);
  line(`M0 ${Y(52.5)}H${W}`);
  g.append(el('circle', { cx: 34, cy: Y(52.5), r: 9.15, class: 'wl' }));
  for (const e of [0, 1]) { const x = (d) => (e ? L - d : 0); rect(x(16.5), 13.84, 16.5, 40.32); rect(x(5.5), 24.84, 5.5, 18.32); g.append(el('rect', { x: 30.34, y: e ? Y(L) - 1.4 : Y(0), width: 7.32, height: 1.4, class: 'wl' })); }

  const lim = (v) => Math.max(-MAX_MOVE, Math.min(MAX_MOVE, v));
  const mine = me.map((m, k) => { const d = board?.[m.label]?.[ph.id], s = spots[k]; return { ...m, k, base: s, at: d && ph.move !== undefined ? keep(s[0] + lim(d[0]), s[1] + lim(d[1])) : s, moved: Boolean(d) && ph.move !== undefined }; });
  const opp = them.map((m, k) => ({ ...m, k, at: spots[11 + k] }));
  // a read-only tab (corners, the first seconds) can stack six men on one spot: spread the discs just enough to read
  // every number, each as near his own place as the room allows, all inside the board (5 Dec QA: seven men in one
  // blob on "Corners: ours", the taker cut off at the flag)
  if (ph.move === undefined) spread([...mine.map((m) => [m, 2.05]), ...opp.map((m) => [m, 1.75])], ph.from, [ball, 1.3]);
  // a finger is wider than a disc: on a touch screen each man answers 4.8 m round him (about 46 px on a phone) and a
  // tap picks the man nearest to it, so men stood close are picked as meant (5 Dec QA: 20 px discs)
  const coarse = matchMedia('(pointer: coarse)').matches;
  const toBoard = (ev) => { const r = svg.getScreenCTM().inverse(), q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(r); return [ph.from + SPAN - q.y, W - q.x]; };
  // two men drawn onto one spot: a tap on the one already picked picks the other, so neither is lost under him
  // (5 Dec QA: Wirtz drawn exactly onto Isak, and Isak could no longer be picked)
  const nearest = (ev) => {
    const p = toBoard(ev), c = mine.map((q) => [q, dist(q.at, p)]).filter(([, d]) => d < 6).sort((a, b) => a[1] - b[1]);
    return c[0]?.[0].label === selected && c[1] && c[1][1] - c[0][1] < 1.2 ? c[1][0] : c[0]?.[0] ?? null;
  };

  function ink() {
    inkG.replaceChildren();
    under.replaceChildren();
    notes.replaceChildren();
    // where each man stood on average in the last match (app.js `ringsOf`), tied to his disc when it is far
    for (const m of mine) {
      const r = stood?.[m.label];
      if (!r) continue;
      const p = [X(r[1]), Y(r[0])], q = [X(m.at[1]), Y(m.at[0])], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d > 3.4) under.append(el('path', { d: `M${f1(q[0] + ((p[0] - q[0]) / d) * 2.2)} ${f1(q[1] + ((p[1] - q[1]) / d) * 2.2)}L${f1(p[0] - ((p[0] - q[0]) / d) * 1.3)} ${f1(p[1] - ((p[1] - q[1]) / d) * 1.3)}`, class: 'wstoodl' }));
      under.append(el('circle', { cx: f1(p[0]), cy: f1(p[1]), r: 1.3, class: 'wstood' }));
    }
    for (const m of mine) if (m.moved) under.append(el('circle', { cx: X(m.base[1]), cy: Y(m.base[0]), r: 1.6, class: 'wghost' }), el('path', { d: `M${X(m.base[1])} ${Y(m.base[0])}L${X(m.at[1])} ${Y(m.at[0])}`, class: 'wmove' }));
    for (const k of marks(ph, { me: mine, them: opp, ball, plan, instr })) {
      const cls = k.theirs ? ' th' : '';
      if (k.kind === 'run' || k.kind === 'pass' || k.kind === 'carry') {
        const p = [X(k.from[1]), Y(k.from[0])], q = [X(k.to[1]), Y(k.to[0])], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d < 3.2) continue;
        const u = [(q[0] - p[0]) / d, (q[1] - p[1]) / d], cut = k.kind === 'run' ? 2.3 : 2.2;
        const s = [p[0] + u[0] * cut, p[1] + u[1] * cut], t = [q[0] - u[0] * (k.kind === 'run' ? 1.2 : 2), q[1] - u[1] * (k.kind === 'run' ? 1.2 : 2)];
        const c = [(s[0] + t[0]) / 2 - u[1] * d * 0.09, (s[1] + t[1]) / 2 + u[0] * d * 0.09];
        const mk = k.theirs ? 'th' : k.kind === 'run' ? 'run' : 'pass';
        inkG.append(el('path', { d: k.kind === 'carry' ? wave(s, t) : `M${f1(s[0])} ${f1(s[1])}Q${f1(c[0])} ${f1(c[1])} ${f1(t[0])} ${f1(t[1])}`, class: `w${k.kind}${cls}`, 'marker-end': `url(#wm-${mk})` }));
      } else if (k.kind === 'line') {
        inkG.append(el('path', { d: `M1 ${Y(k.x)}H67`, class: `wline${k.red ? ' red' : ''}` }));
        notes.append(text(1.6, Y(k.x) - 0.9, k.text, `wtext${k.red ? ' red' : ''}`));
      } else if (k.kind === 'zone') under.append(el('rect', { x: X(k.y + k.h), y: Y(k.x + k.w), width: k.h, height: k.w, class: 'wzone' }));
      else if (k.kind === 'arc') under.append(el('path', { d: `M${34 - k.r} ${Y(105)}A${k.r} ${k.r} 0 0 0 ${34 + k.r} ${Y(105)}Z`, class: 'wzone' }));
      else if (k.kind === 'ring') {
        inkG.append(el('circle', { cx: X(k.at[1]), cy: Y(k.at[0]), r: 2.9, class: 'wring' }));
        if (k.text) notes.append(text(X(k.at[1]), Y(k.at[0]) - 3.2, k.text, 'wtext red mid'));
      }
      else if (k.kind === 'bar') inkG.append(el('path', { d: `M${X(k.y)} ${Y(k.x - 6)}V${Y(k.x + 6)}`, class: 'wbar' }));
      else if (k.kind === 'tie') inkG.append(el('path', { d: `M${X(k.from[1])} ${Y(k.from[0])}L${X(k.to[1])} ${Y(k.to[0])}`, class: 'wtie' }));
    }
  }

  for (const m of opp) men.append(el('g', { class: 'wopp', transform: `translate(${f1(X(m.at[1]))} ${f1(Y(m.at[0]))})` }, el('circle', { r: 1.75 }), text(0, 0.72, m.shirt, 'wnum mid')));
  const ballG = el('g', { class: onball ? 'wball can' : 'wball' }, el('circle', { r: 1.9, class: 'whit' }), el('circle', { r: 0.95 }));
  // a man of ours stood on the ball (the striker on their man, "Without it: Middle") gets it beside his disc, its grip no
  // wider than the gap, so his number shows and a finger on his disc takes him (v1.1 QA: a drag from his center took the
  // ball, 31 of 120 points of his tap area)
  const placeBall = () => {
    const on = mine.map((q) => [q, dist(q.at, ball)]).filter(([, d]) => d < 3.1).sort((a, b) => a[1] - b[1])[0];
    let at = ball;
    // beside him across the pitch, on the ball's side (toward the middle when it is on him): his name goes under or over
    // his disc, so a ball above or below sat on it ("I●k" for Isak at 390)
    if (on) { const [q] = on, s = Math.abs(ball[1] - q.at[1]) > 0.3 ? Math.sign(ball[1] - q.at[1]) : q.at[1] > 34 ? -1 : 1, y = q.at[1] + s * 3.3; at = [q.at[0], y < 1 || y > 67 ? q.at[1] - s * 3.3 : y]; }
    ballG.firstChild.setAttribute('r', on ? 1.2 : 1.9);
    ballG.setAttribute('transform', `translate(${f1(X(at[1]))} ${f1(Y(at[0]))})`);
  };
  // names stay on the board and off each other: each man, top of the board first, writes his name under
  // his disc, else over it, wherever it lands on no other name and the fewest discs; with no room, only his number
  const tagOf = new Map();
  const relabel = () => {
    const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const discs = [...mine.map((q) => [q, 2.1]), ...opp.map((q) => [q, 1.8])].map(([q, r]) => [q, [X(q.at[1]) - r, Y(q.at[0]) - r, X(q.at[1]) + r, Y(q.at[0]) + r]]);
    const placed = [];
    for (const m of [...mine].sort((a, b) => Y(a.at[0]) - Y(b.at[0]))) {
      const tag = tagOf.get(m);
      if (!tag) continue;
      const x = X(m.at[1]), y = Y(m.at[0]), n = tag.lastChild, fs = parseFloat(getComputedStyle(n).fontSize) || 2, w = 0.58 * fs * n.textContent.length;
      const edge = x < 5 ? [-x - 0.6, 'start'] : x > W - 5 ? [W - x + 0.6, 'end'] : [0, 'middle'];
      const x0 = x + edge[0] - (edge[1] === 'middle' ? w / 2 : edge[1] === 'end' ? w : 0);
      // [x, anchor, baseline, box]: under him, over him, then beside him, right and left, where the board has room
      const tries = [[edge[0], edge[1], 2.05 + 0.975 * fs, [x0, y + 1.4, x0 + w, y + 2.05 + 1.325 * fs]], [edge[0], edge[1], -2.05 - 0.35 * fs, [x0, y - 2.05 - 1.65 * fs, x0 + w, y - 2.1]],
        ...(x + 2.5 + w < W + 0.8 ? [[2.5, 'start', 0.35 * fs, [x + 2.3, y - 0.45 * fs, x + 2.5 + w, y + 0.6 * fs]]] : []), ...(x - 2.5 - w > -0.8 ? [[-2.5, 'end', 0.35 * fs, [x - 2.5 - w, y - 0.45 * fs, x - 2.3, y + 0.6 * fs]]] : [])]
        .map(([tx, anchor, at, box]) => [tx, anchor, at, box, placed.filter((q) => hit(q, box)).length * 10 + discs.filter(([q, d]) => q !== m && hit(d, box)).length]);
      const best = tries.reduce((u, v) => (v[4] < u[4] ? v : u)), show = best[4] < (ph.move === undefined ? 1 : 10);
      n.setAttribute('x', f1(best[0]));
      n.style.textAnchor = best[1];
      n.setAttribute('y', f1(best[2]));
      n.style.display = show ? '' : 'none';
      if (show) placed.push(best[3]);
    }
  };
  // the picked man goes on top on a touch screen, so his wider hit is his and a drag on him moves him. A finger's hit is
  // 44 px on the smallest board (300 px wide, 72 units: 5.4 units; v1 QA: 4.8 made 41x43 on a phone on its side)
  for (const m of coarse ? [...mine].sort((a, b) => (a.label === selected) - (b.label === selected)) : mine) {
    const can = ph.move !== undefined;
    const tag = el('g', { class: `wman${m.role === 'GK' ? ' gk' : ''}${can ? ' can' : ''}${m.moved ? ' moved' : ''}${selected === m.label ? ' sel' : ''}`, 'data-man': m.label },
      el('circle', { r: can && coarse ? 5.4 : 3.4, class: 'whit' }), el('circle', { r: 2.05, class: 'wdisc' }), text(0, 0.85, m.shirt, 'wnum mid'), text(0, 4, m.name, 'wname mid'));
    const place = () => {
      const x = X(m.at[1]);
      tag.setAttribute('transform', `translate(${f1(x)} ${f1(Y(m.at[0]))})`);
      relabel();
    };
    tagOf.set(m, tag);
    place();
    const put = (at, done) => {
      // the engine takes a move of up to MAX_MOVE m each way, so the board stops there too
      m.at = keep(...[0, 1].map((c) => Math.max(m.base[c] - MAX_MOVE, Math.min(m.base[c] + MAX_MOVE, at[c]))));
      if (dist(m.at, m.base) < 0.8) m.at = m.base;
      m.moved = m.at !== m.base;
      tag.classList.toggle('moved', m.moved);
      place();
      placeBall();
      ink();
      // while he is dragged, the line under the board says what the engine cannot give him there
      say?.(m.moved ? limitText(ph, m.at, spots, ball, [m.at[0] - m.base[0], m.at[1] - m.base[1]], board?.[m.label]) : '', m.label);
      if (done) onmove(m.label, m.moved ? [+(m.at[0] - m.base[0]).toFixed(1), +(m.at[1] - m.base[1]).toFixed(1)] : null);
    };
    if (can) {
      tag.setAttribute('tabindex', '0');
      tag.setAttribute('role', 'button');
      tag.setAttribute('aria-label', `${m.label} ${m.full}${m.moved ? `, ${moveText([m.at[0] - m.base[0], m.at[1] - m.base[1]])}` : ''}. Arrow keys move him a meter, Delete puts him back.`);
      drag(svg, tag, (p) => put(p), (p, moved, ev) => (moved ? put(p, true) : onselect(((ev && nearest(ev)) || m).label)), () => m.at, selected === m.label);
      tag.addEventListener('keydown', (e) => {
        const step = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, 1], ArrowRight: [0, -1] }[e.key];
        if (step) { e.preventDefault(); put([m.at[0] + step[0], m.at[1] + step[1]], true); }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); put(m.base, true); }
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onselect(m.label); }
      });
    }
    men.append(tag);
  }
  placeBall();
  men.append(ballG);
  // the ball only slides sideways, so a finger going up or down on it still scrolls the page (touch-action: pan-y)
  if (onball) drag(svg, ballG, (p) => { ball = [ball[0], Math.max(3, Math.min(65, p[1]))]; placeBall(); }, (p, moved) => moved && onball(ball[1]), () => ball, true, true);
  ink();

  /** On a touch screen a finger on a man scrolls the page unless he was tapped first: a thumb scrolling past the
   *  board on a phone used to drag whoever it landed on (a swipe on van Dijk moved him 52 m upfield, 5 Dec). A tap
   *  picks him (onselect), the next drag moves him. A mouse drags at once. */
  function drag(root, node, move, end, start, picked = true, sideways = false) {
    node.addEventListener('touchstart', (e) => { if (picked && !sideways) e.preventDefault(); }, { passive: false });
    node.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (e.pointerType === 'touch' && !picked) {
        // not picked: let the page scroll, and a finger that lifts where it landed is a tap that picks him
        const x0 = e.clientX, y0 = e.clientY;
        const up = (ev) => { off(); if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 10) end(null, false, ev); };
        const off = () => { node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', off); };
        node.addEventListener('pointerup', up);
        node.addEventListener('pointercancel', off);
        return;
      }
      if (!sideways || e.pointerType !== 'touch') e.preventDefault();
      node.setPointerCapture(e.pointerId);
      const at = toBoard, p0 = at(e), s0 = start();
      let moved = false, last = s0;
      const go = (ev) => {
        const p = at(ev);
        if (!moved && Math.hypot(p[0] - p0[0], p[1] - p0[1]) < 0.7) return;
        moved = true;
        last = [s0[0] + p[0] - p0[0], s0[1] + p[1] - p0[1]];
        move(last);
      };
      // a cancel (the page took the finger for a scroll, or the system took it) puts him back where he was
      const stop = (ev) => { node.removeEventListener('pointermove', go); node.removeEventListener('pointerup', stop); node.removeEventListener('pointercancel', stop); if (ev.type === 'pointercancel') { if (moved) move(s0); return; } end(last, moved, ev); };
      node.addEventListener('pointermove', go);
      node.addEventListener('pointerup', stop);
      node.addEventListener('pointercancel', stop);
    });
  }
}
/** Push overlapping discs ([man, radius]) apart, off the ball and inside the touchlines, each drawn back toward his
 *  real place. ball: [where, radius], it stays put. */
function spread(list, from, [ball, br]) {
  const home = list.map(([m]) => m.at), p = home.map((a) => [...a]);
  const inside = (q, r) => [Math.max(from + r - 0.9, Math.min(from + SPAN + 0.9 - r, q[0])), Math.max(r - 0.3, Math.min(W + 0.3 - r, q[1]))];
  for (let it = 0; it < 90; it++) {
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        const need = list[i][1] + list[j][1] + 0.35, d = dist(p[i], p[j]);
        if (d >= need) continue;
        const u = d > 1e-3 ? [(p[j][0] - p[i][0]) / d, (p[j][1] - p[i][1]) / d] : [Math.cos(i + j), Math.sin(i + j)], k = (need - d) / 2;
        p[i] = [p[i][0] - u[0] * k, p[i][1] - u[1] * k];
        p[j] = [p[j][0] + u[0] * k, p[j][1] + u[1] * k];
      }
      const need = list[i][1] + br, d = dist(p[i], ball);
      if (d < need) { const u = d > 1e-3 ? [(p[i][0] - ball[0]) / d, (p[i][1] - ball[1]) / d] : [-1, 0]; p[i] = [ball[0] + u[0] * need, ball[1] + u[1] * need]; }
    }
    for (let i = 0; i < p.length; i++) p[i] = inside([p[i][0] + (home[i][0] - p[i][0]) * 0.04, p[i][1] + (home[i][1] - p[i][1]) * 0.04], list[i][1]);
  }
  list.forEach(([m], i) => { m.at = p[i]; });
}
function text(x, y, t, cls) { const e = el('text', { x, y, class: cls }); e.textContent = t; return e; }
function wave(s, t) {
  const d = Math.hypot(t[0] - s[0], t[1] - s[1]), u = [(t[0] - s[0]) / d, (t[1] - s[1]) / d], n = Math.max(2, Math.round(d / 2.4));
  let p = `M${f1(s[0])} ${f1(s[1])}`;
  for (let k = 0; k < n; k++) {
    const m = ((k + 0.5) / n) * d, e = ((k + 1) / n) * d, o = k % 2 ? -1.3 : 1.3;
    p += `Q${f1(s[0] + u[0] * m - u[1] * o)} ${f1(s[1] + u[1] * m + u[0] * o)} ${f1(s[0] + u[0] * e)} ${f1(s[1] + u[1] * e)}`;
  }
  return p;
}
function defs() {
  const m = (id) => el('marker', { id: `wm-${id}`, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 2.6, markerHeight: 2.6, markerUnits: 'userSpaceOnUse', orient: 'auto' }, el('path', { d: 'M0 0L10 5L0 10Z', class: `wh-${id}` }));
  return el('defs', {}, m('run'), m('pass'), m('th'));
}
