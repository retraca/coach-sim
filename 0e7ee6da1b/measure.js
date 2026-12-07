// What a team did in a match, measured from the recorded frames and events: the other half of every ask.
// measure(m, t, roles) -> {key: [value, times]}; m = {meta, frames}, t = team 0 or 1, roles = [eleven, eleven].
// `times` is how often it could have happened; 0 = it never came up. No DOM.
const ST = 69, HZ = 30;
const FB = new Set(['RB', 'LB']), WIDE = new Set(['RW', 'LW']), BACK = new Set(['RB', 'LB', 'RCB', 'LCB']), FWD = new Set(['RW', 'LW', 'ST']);
const OUT = ['out: throw-in', 'out: goal kick', 'out: corner', 'goal', 'own goal', 'foul', 'offside', 'half-time'];

export function measure(m, t, roles, from = 0, to = Infinity, free = 0) {
  const { meta, frames: F } = m, half = meta.half_tick, K = Object.fromEntries(meta.kinds.map((n, k) => [n, k]));
  const every = meta.frame_every, last = F.length / ST - 1;
  const flip = (tick, q) => (tick < half) !== (q === 0); // team q attacks -x then
  const own = (tick, q, x, y) => (flip(tick, q) ? [105 - x, 68 - y] : [x, y]);
  const at = (tick, i, q) => { const p = Math.max(0, Math.min(last, Math.round(tick / every))) * ST + i * 3; return own(tick, q, F[p] / 100, F[p + 1] / 100); };
  const gone = new Map(meta.sent_off.map(([tk, a]) => [a, tk]));
  const on = (i, tick) => !(gone.get(i) <= tick);
  const mine = [...Array(10)].map((_, k) => t * 11 + k + 1), theirs = [...Array(10)].map((_, k) => (1 - t) * 11 + k + 1);
  const role = (i) => roles[Math.floor(i / 11)][i % 11];
  const E = meta.events.filter((e) => e[0] >= from && e[0] < to);
  const A = {};
  const add = (k, v, w = 1) => { const a = (A[k] ??= [0, 0]); a[0] += v * w; a[1] += w; };
  const nearest = (tick, who, x, y, q) => who.filter((i) => on(i, tick)).reduce((b, i) => { const [a, c] = at(tick, i, q), d = Math.hypot(a - x, c - y); return d < b[0] ? [d, i] : b; }, [99, -1]);

  // dead time, and who has the ball
  const dead = [];
  let since = null;
  const hold = []; // [tick, team, x, y (world m), open play?]
  for (const e of E) {
    const n = meta.kinds[e[1]];
    if (OUT.includes(n)) since ??= e[0];
    if ((n === 'restart taken' || n === 'kickoff') && since !== null) { dead.push([since, e[0]]); since = null; }
    const has = ['pass', 'pass complete', 'interception', 'tackle won', 'loose ball won', 'shot', 'cross', 'clearance', 'kickoff'].includes(n);
    if (has && e[3] < 2 && (!hold.length || hold[hold.length - 1][1] !== e[3])) hold.push([e[0], e[3], e[4] / 100, e[5] / 100, ['interception', 'tackle won', 'loose ball won'].includes(n)]);
  }
  let dk = 0, hk = 0;
  const T1 = Math.min(to, meta.ticks - 1);
  for (let tick = from; tick < T1; tick += 15) {
    while (dk < dead.length && dead[dk][1] <= tick) dk++;
    if (dk < dead.length && tick >= dead[dk][0]) continue;
    while (hk + 1 < hold.length && hold[hk + 1][0] <= tick) hk++;
    if (!hold.length || hold[hk][0] > tick) continue;
    const have = hold[hk][1] === t, [bx, by] = at(tick, 22, t);
    const pos = mine.filter((i) => on(i, tick)).map((i) => [i, ...at(tick, i, t)]);
    const xs = pos.map((p) => p[1]).sort((a, b) => a - b), ys = pos.map((p) => p[2]);
    if (have && bx > 70) {
      add('men_back', pos.filter((p) => p[1] < bx - 20).length);
      for (const [i, , y] of pos) if (WIDE.has(role(i))) add('winger_line', 34 - Math.abs(y - 34)); else if (FB.has(role(i))) add('back_line_gap', 34 - Math.abs(y - 34));
    }
    if (!have) {
      if (bx > 60) add('line_high', (xs[0] + xs[1] + xs[2] + xs[3]) / 4);
      if (bx > 25 && bx < 75) add('block_width', Math.max(...ys) - Math.min(...ys));
      if (bx < 30) add('men_up', pos.filter((p) => p[1] > 40).length);
      if (bx > 52.5) {
        add('tight', theirs.filter((i) => on(i, tick)).reduce((s, i) => { const [x, y] = at(tick, i, t); return s + nearest(tick, mine, x, y, t)[0]; }, 0) / 10);
        const six = theirs.find((i) => role(i) === 'DM');
        if (six) { const [x, y] = at(tick, six, t); add('on_six', nearest(tick, mine, x, y, t)[0] < 5 ? 1 : 0); }
      }
    }
  }
  // the press: where their spell with the ball is first challenged
  hold.forEach((s, k) => {
    const end = Math.min(hold[k + 1]?.[0] ?? T1, s[0] + 25 * HZ);
    if (s[1] === t) {
      const lost = hold[k + 1];
      if (s[4] && lost) { // we won it
        const [x0] = own(s[0], t, s[2], s[3]);
        const [x1] = at(Math.min(lost[0], s[0] + 6 * HZ), 22, t);
        add('gain6', x1 - x0);
      }
      return;
    }
    if (end - s[0] < 45) return;
    // a spell they start in their own third from a dead ball or their keeper: where our first man gets to the ball
    if (!s[4] && own(s[0], t, s[2], s[3])[0] > 70) for (let tick = s[0] + 30; tick < end; tick += 15) {
      const [bx, by] = at(tick, 22, t);
      if (nearest(tick, mine, bx, by, t)[0] < 3 && bx < 100) { add('press_at', bx); break; }
    }
    if (s[4]) { // we lost it in open play
      const [x0] = own(s[0], t, s[2], s[3]);
      const back = hold[k + 1] && hold[k + 1][4] && hold[k + 1][0] - s[0] <= 5 * HZ ? 1 : 0;
      add('won5', back);
      add(x0 > 52.5 ? 'won5_theirs' : 'won5_ours', back);
      const [x, y] = at(s[0] + 90, 22, t);
      const ch = mine.filter((i) => on(i, s[0]) && (() => { const [a, c] = at(s[0] + 90, i, t); return Math.hypot(a - x, c - y) < 10; })()).length;
      add('chasers', ch);
      if (x0 > 52.5) add('chasers_theirs', ch);
      add('behind3', mine.filter((i) => on(i, s[0]) && at(s[0] + 120, i, t)[0] < x).length);
    }
  });
  let prev = null, rest = null;
  for (let k = 0; k < E.length; k++) {
    const e = E[k], n = meta.kinds[e[1]], tick = e[0];
    if (OUT.includes(n)) rest = [n, e[3], tick];
    const [x, y] = own(tick, t, e[4] / 100, e[5] / 100);
    if (n === 'pass' || n === 'cross') {
      const dead2 = rest && tick - rest[2] < 90 * HZ ? rest[0] : null;
      const to2 = e[6] < 22 ? at(tick, e[6], t) : null;
      if (e[3] === t && n === 'pass' && to2) {
        const d = Math.hypot(to2[0] - x, to2[1] - y);
        if (dead2 === 'out: goal kick' && e[2] % 11 === 0) add('gk_short', d < 32 ? 1 : 0);
        else if (dead2 === 'out: corner' && x > 100) add('corner_short', 1);
        else if (!dead2 && x < 52.5 && e[2] % 11 !== 0) {
          add('exit_middle', Math.abs(to2[1] - 34) < 14 ? 1 : 0);
          add('exit_wide', Math.abs(to2[1] - 34) > 20 ? 1 : 0);
          add('exit_long', d > 28 && to2[0] > x + 18 ? 1 : 0);
        }
      }
      if (e[3] !== t && n === 'pass' && to2) {
        const here = nearest(tick, mine, x, y, t)[0];
        if (free) add('free_share', e[2] % 11 === free ? 1 : 0);
        const [x1, y1] = to2, after = () => { for (let q = tick + 15; q < tick + 120; q += 15) { const [a, c] = at(q, 22, t); if (nearest(q, mine, a, c, t)[0] < 3) return 1; } return 0; };
        if (!dead2 && x > 45) { const hit = after(); add(x1 > x + 3 ? 'after_back' : 'after_notback', hit); add(y1 < 9 || y1 > 59 ? 'after_wide' : 'after_notwide', hit); }
        if (here < 4 && Math.abs(y - 34) > 6 && Math.abs(y - 34) < 24 && x > 25 && !dead2) add('shown_out', Math.abs(to2[1] - 34) > Math.abs(y - 34) ? 1 : 0);
      }
      if (n === 'cross' && e[3] === t) {
        if (dead2 === 'out: corner') { add('corner_cross', 1); add('corner_short', 0); const nx = E.slice(k + 1, k + 6).find((q) => Math.hypot(q[4] - e[4], q[5] - e[5]) > 800); if (nx) { const [, y2] = own(nx[0], t, nx[4] / 100, nx[5] / 100); add('corner_near', (y2 - 34) * (y - 34) > 0 ? 1 : 0); } } else {
          add('crosses', 1);
          add('cross_byline', x > 93 ? 1 : 0);
          add('cross_box', mine.filter((i) => on(i, tick)).filter((i) => { const [a, c] = at(tick, i, t); return a > 88.5 && Math.abs(c - 34) < 20.16; }).length);
        }
      }
      if (prev && prev[1] === e[2] && e[3] === t && !dead2 && tick - prev[0] < 8 * HZ) add('on_ball', (tick - prev[0]) / HZ);
      rest = null;
    }
    if (n === 'shot' && e[3] === t && rest?.[0] !== 'out: corner') {
      add('shot_box', x > 88.5 && Math.abs(y - 34) < 20.16 ? 1 : 0);
      add('shot_m', Math.hypot(105 - x, 34 - y));
    }
    if ((n === 'pass complete' || n === 'interception' || n === 'loose ball won') && e[3] === t) prev = [tick, e[2]]; else if (n !== 'restart taken') prev = n === 'pass' || n === 'cross' || n === 'shot' ? null : prev;
    if ((n === 'tackle won' || n === 'tackle lost') && e[3] === t) add('tackles', 1);
    if (n === 'foul' && e[3] === t) { add('fouls', 1); const last2 = hold.filter((s) => s[0] <= tick).pop(); if (last2 && last2[1] !== t && last2[4] && tick - last2[0] < 8 * HZ && x > 30 && x < 75) add('foul_break', 1); }
    if (n === 'out: corner') {
      const attack = e[3] === t;
      const when = tick + 8 * HZ;
      if (!attack) add('corner_up', mine.filter((i) => on(i, tick) && at(when, i, t)[0] > 40).length);
    }
    if (n === 'pass complete' && e[3] !== t && FB.has(role(e[2])) && own(tick, t, e[4] / 100, e[5] / 100)[0] > 52.5) {
      const f = nearest(tick + 45, mine, ...at(tick + 45, e[2], t), t);
      add('jump', f[0] < 5 ? 1 : 0);
    }
  }
  // a press that waits for its cue: how much likelier a man on the ball is after it than after their other passes
  for (const c of ['back', 'wide']) if (A[`after_${c}`] && A[`after_not${c}`]) { const q = A[`after_${c}`], o = A[`after_not${c}`]; A[`cue_${c}`] = [(q[0] / q[1] - o[0] / o[1]) * q[1], q[1]]; }
  return Object.fromEntries(Object.entries(A).map(([k, [s, n]]) => [k, ['crosses', 'tackles', 'fouls', 'foul_break', 'corner_cross'].includes(k) ? [s, n] : [s / n, n]]));
}
