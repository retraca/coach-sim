// Second tiers, promotion and relegation (v1.1 row 9: research/12-second-tiers.md, read 6 Dec 2026). Each league's
// second tier as rules, a cheap season from club strength for the divisions the coach is not in, and who goes up and
// down by the real rules: automatic places, the second tier's promotion play-offs (a ladder), the top flight's
// relegation play-off against the club its rules name, reserve sides that cannot go up (their place passes on), and
// Argentina's two ways down. Plain data and pure functions (no DOM, no career state), checked from careercheck.mjs.
// (P) published, (E) our estimate.
import * as F from './formats.js';
import { GOALS } from './cup.js';

/** A ladder round: ties [a, b] where a number is a place among the clubs that may go up and 'wK' the winner of the
 * round before's tie K; legs; et: extra time and penalties on a level tie, else the higher-placed club goes through;
 * n: a neutral ground (one match). The higher-placed club is at home in the one match or the second leg. */
const R = (ties, legs = 1, et = true, n = false) => ({ ties, legs, et, n });
/** Each top flight's second tier. n: clubs; legs: meetings; up: the places that go straight up; ladder: the promotion
 * play-offs (rounds); lup: how many ladder winners go straight up (0: the winner plays the top flight's club instead);
 * po: the top flight's relegation play-offs as [top-flight place, the tier's place or 'L' the ladder's winner]; down:
 * the top flight's places that go straight down; down2: the tier's last clubs that go down to the third tier. start and
 * end: the tier's real dates where read (P), else the top flight's (E). Sources: research/12 sections 2-7. */
export const TIERS = {
  'Premier League': { name: 'Championship', n: 24, legs: 2, up: [1, 2], ladder: [R([[5, 8], [6, 7]]), R([[3, 'w1'], [4, 'w0']], 2), R([['w0', 'w1']], 1, true, true)], lup: 1, down: [18, 19, 20], down2: 3, start: '2026-08-14', end: '2027-05-01' },
  // the semi-finals' level aggregate goes to the higher-placed club (E: the rules' wording read for the final only)
  'La Liga': { name: 'Segunda División', n: 22, legs: 2, up: [1, 2], ladder: [R([[3, 6], [4, 5]], 2, false), R([['w0', 'w1']], 2)], lup: 1, down: [18, 19, 20], down2: 4 },
  // a level tie goes to the higher-placed club throughout (P: Serie B's rule)
  'Serie A': { name: 'Serie B', n: 20, legs: 2, up: [1, 2], ladder: [R([[5, 8], [6, 7]], 1, false), R([[3, 'w1'], [4, 'w0']], 2, false), R([['w0', 'w1']], 2, false)], lup: 1, down: [18, 19, 20], down2: 3 },
  Bundesliga: { name: '2. Bundesliga', n: 18, legs: 2, up: [1, 2], po: [[16, 3]], down: [17, 18], down2: 2 },
  // 4th v 5th, the winner at the 3rd (single matches), then the winner v Ligue 1's 16th over two legs (P, new in 2026/27)
  'Ligue 1': { name: 'Ligue 2', n: 18, legs: 2, up: [1, 2], ladder: [R([[4, 5]]), R([[3, 'w0']])], lup: 0, po: [[16, 'L']], down: [17, 18], down2: 2 },
  // the 2nd to 5th play two-legged semi-finals and a final for the second place up (P)
  'Pro League': { name: 'Challenger Pro League', n: 15, legs: 2, up: [1], ladder: [R([[2, 5], [3, 4]], 2), R([['w0', 'w1']], 2)], lup: 1, down: [17, 18], down2: 2 },
  'Primeira Liga': { name: 'Liga Portugal 2', n: 18, legs: 2, up: [1, 2], po: [[16, 3]], down: [17, 18], down2: 2 },
  // 3rd to 8th (P); the rounds' shape is E (the real one mixes in the period winners): as the Championship's, two legs;
  // the winner plays the Eredivisie's 16th over two legs (P, new in 2026/27)
  Eredivisie: { name: 'Eerste Divisie', n: 20, legs: 2, up: [1, 2], ladder: [R([[5, 8], [6, 7]], 2), R([[3, 'w1'], [4, 'w0']], 2), R([['w0', 'w1']], 2)], lup: 0, po: [[16, 'L']], down: [17, 18], down2: 0 },
  'Süper Lig': { name: 'TFF 1. Lig', n: 20, legs: 2, up: [1, 2], ladder: [R([[4, 7], [5, 6]]), R([['w0', 'w1']], 2), R([[3, 'w0']], 1, true, true)], lup: 1, down: [16, 17, 18], down2: 4 },
  // 3rd v 4th, the winner v the 2nd, the winner v the Premiership's 11th, all two legs (P)
  'Scottish Premiership': { name: 'Scottish Championship', n: 10, legs: 4, up: [1], ladder: [R([[3, 4]], 2), R([[2, 'w0']], 2)], lup: 0, po: [[11, 'L']], down: [12], down2: 1 },
  'Super League Greece': { name: 'Super League 2', n: 16, legs: 2, up: [1, 2], down: [13, 14], down2: 4 },
  'Swiss Super League': { name: 'Challenge League', n: 10, legs: 4, up: [1], po: [[11, 2]], down: [12], down2: 1 },
  'Austrian Bundesliga': { name: '2. Liga', n: 16, legs: 2, up: [1], down: [12], down2: 3 },
  Superliga: { name: '1st Division', n: 12, legs: 2, up: [1, 2], down: [11, 12], down2: 2 },
  'Czech First League': { name: 'National Football League', n: 16, legs: 2, up: [1], po: [[14, 3], [15, 2]], down: [16], down2: 2 },
  Ekstraklasa: { name: 'I liga', n: 18, legs: 2, up: [1, 2], ladder: [R([[3, 6], [4, 5]]), R([['w0', 'w1']])], lup: 1, down: [16, 17, 18], down2: 3 },
  HNL: { name: 'Prva NL', n: 16, legs: 2, up: [1], down: [10], down2: 1 },
  'Russian Premier League': { name: 'First League', n: 18, legs: 2, up: [1, 2], po: [[13, 4], [14, 3]], down: [15, 16], down2: 3 },
  'Saudi Pro League': { name: 'First Division', n: 18, legs: 2, up: [1, 2], ladder: [R([[3, 6], [4, 5]]), R([['w0', 'w1']])], lup: 1, down: [16, 17, 18], down2: 3 },
  // 3rd v 4th over two legs, the winner v Allsvenskan's 14th (P)
  Allsvenskan: { name: 'Superettan', n: 16, legs: 2, up: [1, 2], ladder: [R([[3, 4]], 2)], lup: 0, po: [[14, 'L']], down: [15, 16], down2: 2 },
  // 5th v 6th, the winner at the 4th, the winner at the 3rd (single matches), then v Eliteserien's 14th (P)
  Eliteserien: { name: 'First Division', n: 16, legs: 2, up: [1, 2], ladder: [R([[5, 6]]), R([[4, 'w0']]), R([[3, 'w0']])], lup: 0, po: [[14, 'L']], down: [15, 16], down2: 2 },
  // 3rd v 6th and 4th v 5th over two legs, both winners up, a level aggregate to the higher-placed club (P)
  Brasileirão: { name: 'Série B', n: 20, legs: 2, up: [1, 2], ladder: [R([[3, 6], [4, 5]], 2, false)], lup: 2, down: [17, 18, 19, 20], down2: 4, start: '2027-03-20', end: '2027-11-27' },
  // one table of 36, everyone once (E: the real 2026 had two zones); the 1st up, the 2nd to 8th play off for a second
  // place (P), single matches with the 2nd waiting in the semi-final (E: the real byes not read). Argentina sends down the
  // annual table's last and the three-season average's last (argentina below)
  'Liga Profesional': { name: 'Primera Nacional', n: 36, legs: 1, up: [1], ladder: [R([[3, 8], [4, 7], [5, 6]]), R([[2, 'w2'], ['w0', 'w1']]), R([['w0', 'w1']], 1, true, true)], lup: 1, down: [], argentina: true, down2: 4 },
  // no promotion from the Liga de Expansión (P)
  'Liga MX': { name: 'Liga de Expansión', n: 16, legs: 1, up: [], down: [], down2: 0, closed: true },
  // J2: a draw in the play-offs sends the higher-placed club through (P)
  'J1 League': { name: 'J2 League', n: 20, legs: 2, up: [1, 2], ladder: [R([[3, 6], [4, 5]], 1, false), R([['w0', 'w1']], 1, false, true)], lup: 1, down: [18, 19, 20], down2: 3 },
};

/** The top flights' meetings in the cheap season (E: a split or a second phase counted as a third meeting, as the
 * clubs play about that many rounds; Argentina's 30 once, as its 2027 table; the rest twice). */
export const TOP_LEGS = { 'Scottish Premiership': 3, 'Swiss Super League': 3, 'Liga Profesional': 1, Superliga: 3, 'Austrian Bundesliga': 3, HNL: 4 };
/** Lifts (E): a promoted club plays above its squad's level in its first season up, a relegated one below (the real
 * clubs spend on promotion and lose men and money on relegation), each lift halved every season after. Calibrated on
 * the cheap season (tools calib.mjs, 100 runs of 10 seasons, the league goal model of cup.js GOALS) against the big five
 * 2010-2026 (research/12 section 8): promoted clubs stay up 62.3%, relegated clubs come back within a season 28.2% and
 * within two 42.6%. Refit 6 Dec 2026 for the steeper league goal model (.75 and .5 before). Still short: promoted clubs
 * take 40.6 points a 38-match season where the real ones take 37.5 (the game's bottom places hold more points than the
 * real ones), and England's stay up 44% (53%). */
export const LIFT = { up: 0.82, down: 0.52, fade: 0.5 };
/** A second tier's season for the coach's club (season.js stages): its table, then its promotion play-offs, the last
 * round the top flight's relegation play-off when its rules have one ('TP': the top flight's club at place P). */
export function tierStages(T) {
  const rounds = [...(T.ladder ?? []).map((r) => ({ ties: r.ties, legs: r.legs, et: r.et, n: r.n })), ...(T.po?.length ? [{ ties: T.po.map(([p, ref]) => [`T${p}`, ref === 'L' ? 'w0' : ref]), legs: 2, et: true, n: false, po: true }] : [])];
  return [{ kind: 'rr', legs: T.legs, t: 0 }, ...(rounds.length ? [{ kind: 'up', name: 'Promotion play-offs', rounds, legs: rounds.map((r) => r.legs), t: 0 }] : [])];
}

// ---------- dice and a cheap match ----------
const step = (s) => { let t = (s = (s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296]; };
export function dice(seed) { let s = seed >>> 0; return () => { let x; [s, x] = step(s); return x; }; }
export const seedOf = (...xs) => { let x = 2166136261; for (const ch of xs.join('|')) x = Math.imul(x ^ ch.charCodeAt(0), 16777619); return x >>> 0; };
const poisson = (rnd, lam) => { const L = Math.exp(-lam); let k = 0, p = rnd(); while (p > L) { k++; p *= rnd(); } return k; };
/** A match from club strength, as career.js plays the other matches: 1.4 goals each, 0.25 a strength unit, a home
 * edge of 0.1 (research 4.3). */
export const score = (rnd, sh, sa, n = false) => { const e = n ? 0 : 0.1, { k, base } = GOALS.league; return [poisson(rnd, base * Math.exp(k * (sh - sa) + e)), poisson(rnd, base * Math.exp(k * (sa - sh) - e))]; };

/** A division's league season from strength: every club meets every other `legs` times in round-robin order; `upto`
 * rounds only (the table as it stands). The dice run in the same order every time, so a table read part way through
 * is the start of the full one. Returns the rows best first: { club, p, w, d, l, gf, ga, pts }. */
export function simTable(clubs, str, legs, seed, upto = Infinity) {
  const rnd = dice(seed), rounds = F.roundRobin([...clubs].sort(), legs), fx = [];
  rounds.forEach((pairs, r) => { for (const [h, a] of pairs) { const s = score(rnd, str[h] ?? 0, str[a] ?? 0); if (r < upto) fx.push({ h, a, s }); } });
  return { rows: F.tableFrom(clubs, fx).map(({ form, ...x }) => x), rounds: rounds.length };
}
/** A tie from strength: hi is the higher-placed club (at home in the one match or the second leg). */
export function simTie(rnd, hi, lo, str, { legs = 1, et = true, n = false } = {}) {
  const g = [0, 0];
  for (let l = 0; l < legs; l++) { const home = l === legs - 1 ? hi : lo, s = score(rnd, str[home] ?? 0, str[home === hi ? lo : hi] ?? 0, n && legs === 1); if (home === hi) { g[0] += s[0]; g[1] += s[1]; } else { g[0] += s[1]; g[1] += s[0]; } }
  if (g[0] !== g[1]) return { hi, lo, g, w: g[0] > g[1] ? hi : lo };
  if (!et) return { hi, lo, g, w: hi, how: 'as the higher-placed club' };
  const x = score(rnd, (str[hi] ?? 0) / 3, (str[lo] ?? 0) / 3, true).map((v) => Math.round(v / 3));
  if (x[0] !== x[1]) return { hi, lo, g, w: x[0] > x[1] ? hi : lo, how: 'after extra time' };
  return { hi, lo, g, w: rnd() < 0.5 ? hi : lo, how: 'on penalties' };
}

// ---------- the ladder and the moves ----------
/** The ladder's ties from a table of the clubs that may go up (best first). play(hi, lo, round) gives a tie's winner
 * object ({ w }); returns { ties: [[tie, ...] a round], w: [the last round's winners] }. */
export function ladder(rounds, elig, play) {
  const out = [];
  let prev = [];
  const place = (x) => elig.indexOf(x);
  for (const [k, r] of rounds.entries()) {
    const ties = [];
    for (const [a, b] of r.ties) {
      const ref = (v) => (typeof v === 'number' ? elig[v - 1] : prev[Number(v.slice(1))]?.w);
      let x = ref(a), y = ref(b);
      if (!x || !y) continue;
      if (place(y) < place(x)) [x, y] = [y, x];
      ties.push({ ...play(x, y, r, k), hi: x, lo: y, k });
    }
    out.push(ties);
    prev = ties;
  }
  return { ties: out, w: prev.map((t) => t.w) };
}
/** The clubs a tier's rules let go up, best first: reserve sides pass their place on (P). */
export const eligible = (order, reserve) => order.filter((x) => !reserve.has(x));
/** Who meets whom in the top flight's relegation play-offs: [top-flight club, second-tier club] per tie. */
export function poPairs(T, t1, elig, lw) {
  return (T.po ?? []).map(([p, ref]) => [t1[p - 1], ref === 'L' ? lw : elig[ref - 1]]).filter(([a, b]) => a && b);
}
/** A season's moves in one country. t1, t2: the final orders (best first); reserve: the tier's reserve sides; lad: the
 * ladder as played (ladder()); po: the relegation play-offs as played ([{ hi: top-flight club, lo, w }]); arg: for
 * Argentina the average table's last (a club not already down). Returns { up, down, po, lad }. */
export function moves(T, t1, t2, reserve, lad, po, arg = null) {
  if (T.closed) return { up: [], down: [], po: [], lad: null };
  const elig = eligible(t2, reserve), up = T.up.map((p) => elig[p - 1]).filter(Boolean);
  if (lad && T.lup) up.push(...lad.w.slice(0, T.lup));
  const down = T.down.map((p) => t1[p - 1]).filter(Boolean);
  if (T.argentina) { down.push(t1.at(-1)); if (arg && arg !== t1.at(-1)) down.push(arg); else down.push(t1.at(-2)); }
  for (const t of po ?? []) if (t.w !== t.hi) { down.push(t.hi); up.push(t.lo); }
  return { up: [...new Set(up)], down: [...new Set(down)], po: po ?? [], lad };
}

// ---------- a whole country's season, and what it changes ----------
/** The tier's season from strength: its table, then its ladder (the clubs that may go up, best first). */
export function tierSim(T, clubs, reserve, str, seed) {
  const t2 = simTable(clubs, str, T.legs, seedOf(seed, 't2')).rows.map((r) => r.club), rnd = dice(seedOf(seed, 'ladder'));
  const lad = T.ladder ? ladder(T.ladder, eligible(t2, new Set(reserve)), (hi, lo, r) => simTie(rnd, hi, lo, str, r)) : null;
  return { t2, lad };
}
/** The top flight's season from strength (E: one table, everyone `legs` times; the real splits and Argentina's two
 * tournaments are left out for the countries the coach is not in). */
export const topSim = (clubs, str, legs, seed) => simTable(clubs, str, legs, seedOf(seed, 't1')).rows.map((r) => r.club);
/** The relegation play-offs' pairs once both tables are known: [top-flight club, second-tier club]. */
export const poOf = (T, t1, t2, reserve, lad) => poPairs(T, t1, eligible(t2, new Set(reserve)), lad?.w[0]);
/** A season's moves once both orders are known; the relegation play-offs not played (po null) are played from
 * strength. hist: Argentina's points a match per club. */
export function endOf(T, t1, t2, reserve, lad, po, str, seed, hist = null) {
  if (!po) { const rnd = dice(seedOf(seed, 'po')); po = poOf(T, t1, t2, reserve, lad).map(([hi, lo]) => simTie(rnd, hi, lo, str, { legs: 2 })); }
  const arg = T.argentina && hist ? [...t1.slice(0, -1)].sort((a, b) => average(hist, a) - average(hist, b) || t1.indexOf(b) - t1.indexOf(a))[0] : null;
  return moves(T, t1, t2, new Set(reserve), lad, po, arg);
}
/** Strength's luck in the third tier's promotion (E): the best clubs of the third tier as the cup pool has them go up,
 * with a spread of half a unit. */
const gauss = (rnd) => rnd() + rnd() + rnd() + rnd() - 2;
/** The divisions after a season's moves: the clubs up and down between the top two, then the tier's last `down2`
 * (not promoted) swap with the third tier's best (E: by strength with luck; there are no third-tier tables). d: { t1,
 * t2, t3 } names; t2order: the tier's final order; cand: the third tier's clubs that could come up. */
export function applyMoves(T, d, mv, t2order, cand, str, seed) {
  const up = new Set(mv.up), down = new Set(mv.down), rnd = dice(seedOf(seed, 't3'));
  const t1 = [...d.t1.filter((x) => !down.has(x)), ...mv.up].sort();
  const k = Math.min(T.down2 ?? 0, cand.length), gone = k ? t2order.filter((x) => !up.has(x)).slice(-k) : [];
  const rise = cand.map((x) => [x, (str[x] ?? -3) + 0.5 * gauss(rnd)]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, k).map(([x]) => x);
  const t2 = [...d.t2.filter((x) => !up.has(x) && !gone.includes(x)), ...mv.down, ...rise].sort();
  const t3 = [...(d.t3 ?? []).filter((x) => !rise.includes(x)), ...gone];
  return { t1, t2, t3, gone, rise };
}

/** Argentina's average (promedios): points a match over the club's last three top-flight seasons, a promoted club's
 * own seasons only (P: AFA rule, research 12 section 7). hist: { club: [ppg, ...] } newest last. */
export const average = (hist, club) => { const h = (hist[club] ?? []).slice(-3); return h.length ? h.reduce((s, x) => s + x, 0) / h.length : 0; };

/** A second tier's format in words, for its season's first page: n clubs; top: the top flight's short name. */
export function tierWords(T, n, top, reserves = 0) {
  const o = F.ordinal, list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
  const bits = [`The ${T.name}: ${n} clubs, everyone ${T.legs === 1 ? 'once' : T.legs === 2 ? 'twice' : `${T.legs} times`}.`];
  if (T.up.length) bits.push(`The ${list(T.up.map(o))} go${T.up.length > 1 ? '' : 'es'} up.`);
  const nums = (T.ladder ?? []).flatMap((r) => r.ties.flat()).filter((x) => typeof x === 'number');
  const L = (T.po ?? []).find(([, r]) => r === 'L');
  if (nums.length) bits.push(`The ${o(Math.min(...nums))} to ${o(Math.max(...nums))} play the promotion play-offs${T.lup ? ` for ${T.lup === 1 ? 'one more place' : `${T.lup} more places`} up` : L ? `; the winner plays the ${top}'s ${o(L[0])} over two legs for its place` : ''}.`);
  for (const [p, r] of T.po ?? []) if (typeof r === 'number') bits.push(`The ${o(r)} plays the ${top}'s ${o(p)} over two legs for its place.`);
  if (reserves) bits.push('Reserve sides cannot go up: their place passes to the next club.');
  if (T.down2) bits.push(`The bottom ${T.down2 === 1 ? 'club goes' : `${T.down2} go`} down.`);
  return bits.join(' ');
}
/** Words for the season end: the clubs going up and down in the coach's country. */
export function moveWords(T, mv, topName) {
  if (!T || T.closed) return null;
  const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
  const bits = [];
  if (mv.down.length) bits.push(`Down to the ${T.name}: ${list(mv.down)}.`);
  if (mv.up.length) bits.push(`Up to the ${topName}: ${list(mv.up)}.`);
  for (const t of mv.po) {
    const [a, b] = t.g ? [Math.max(...t.g), Math.min(...t.g)] : [];
    bits.push(`Relegation play-off: ${t.w} beat ${t.w === t.hi ? t.lo : t.hi}${t.g ? (a === b ? `, ${a}-${b} on aggregate` : ` ${a}-${b} on aggregate`) : ''}, and ${t.w === t.hi ? 'stay up' : 'go up'}.`);
  }
  if (mv.gone?.length) bits.push(`Down from the ${T.name} to the third tier: ${list(mv.gone)}.`);
  if (mv.rise?.length) bits.push(`Up from the third tier: ${list(mv.rise)}.`);
  return bits.join(' ');
}
