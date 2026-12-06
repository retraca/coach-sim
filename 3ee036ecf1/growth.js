// How men change from one season to the next in a career (stage 3a): development and ageing, the scout's view of a
// young man's ceiling, contract lengths and answers, and retirements. Pure functions; career.js keeps the state and
// rolls the dice. Sources: design/unknowns/08-transfers-and-development.md (8.1-8.4, 12.3, step 9), design/game/
// 10-3d-traits-career.md decision 12, and the local Transfermarkt dump (P, measured for stage 3a). E marks an estimate.

/** Six things that change, each moving a set of abilities. */
export const GROUPS = ['speed', 'sprints', 'phys', 'tech', 'mind', 'gk'];
const OF = { top_speed: 'speed', stamina: 'sprints', acceleration: 'phys', strength: 'phys', jumping: 'phys', scanning: 'mind', tactical_iq: 'mind', composure: 'mind', gk_reach: 'gk', gk_handling: 'gk', gk_distribution: 'gk' };
export const groupOf = (attr) => OF[attr] ?? 'tech';
const GI = Object.fromEntries(GROUPS.map((g, k) => [g, k]));
const steps = (rows) => (a) => { for (const [upto, r] of rows) if (a <= upto) return r; return rows.at(-1)[1]; };
/** Percent a year, on his birthday at age a. phys, tech and mind are research 8.1's schedules; speed and sprints are
 * fitted to decision 12 (top speed -1.5/-3/-4.5% and repeat sprints -10/-20/-33% at 25-29/30-34/35+ against 20-24,
 * P ranges, Rey 2023), which puts the speed peak near 21, not Branquinho's 25.7: both cannot hold, the ranges win.
 * The youth rises of speed and sprints and the keeper curve are E. */
export const RATES = {
  speed: steps([[17, 2], [19, 1], [20, 0.2], [33, -0.33], [99, -0.45]]),
  sprints: steps([[17, 3], [19, 1.5], [20, -0.6], [33, -2.25], [99, -5.8]]),
  phys: steps([[17, 8], [19, 4], [21, 1.5], [23, 0.5], [25, 0], [28, -2], [31, -3], [34, -4], [99, -6]]),
  tech: steps([[17, 7], [19, 3.5], [21, 1.5], [23, 0.6], [27, 0.3], [31, 0.2], [33, 0], [35, -0.8], [99, -2]]),
  mind: steps([[17, 6], [19, 4.5], [21, 3], [24, 2], [27, 1], [30, 0.5], [32, 0], [35, -0.5], [99, -1.5]]),
  gk: steps([[17, 7], [19, 4], [21, 2.5], [24, 1.5], [27, 0.8], [30, 0.4], [32, 0], [34, -1], [36, -2], [99, -3.5]]),
};
/** Research 8.4: who develops early or late, and who declines fast or slow (shift in years, decline multiplier; the
 * weights are E). A man's rate at age a is the standard rate at a - shift, its falls times the multiplier. */
export const PROFILES = [
  { k: 'early', shift: -2, mult: 1, w: 0.15 }, { k: 'standard', shift: 0, mult: 1, w: 0.3 }, { k: 'late', shift: 2, mult: 1, w: 0.15 },
  { k: 'early fast', shift: -2, mult: 1.4, w: 0.1 }, { k: 'standard slow', shift: 0, mult: 0.7, w: 0.15 }, { k: 'late slow', shift: 2, mult: 0.7, w: 0.15 },
];
export const STANDARD = PROFILES[1];
export function profileOf(u) { let s = 0; for (const p of PROFILES) { s += p.w; if (u < s) return p; } return PROFILES.at(-1); }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function rateOf(g, age, prof = STANDARD) { const r = RATES[g](age - prof.shift); return r < 0 ? r * prof.mult : r; }
/** Season-to-season noise, in percent: half a point on speed, a point on the rest (E). */
export const NOISE = GROUPS.map((g) => (g === 'speed' ? 0.5 : 1));
/** Minutes move it (E): growth x (0.6 + 0.8 x share), 0.6 to 1.3, and falls x (1.2 - 0.4 x share), where share is
 * his part of the club's league minutes; a man the career does not follow (share null) gets the schedule as it is. */
export const minutesX = (r, share) => (share == null ? 1 : r > 0 ? clamp(0.6 + 0.8 * share, 0.6, 1.3) : 1.2 - 0.4 * share);
/** One birthday: a multiplier for each group, from his age, profile, minutes and the season's noise (z, standard normals). */
export function yearStep(age, prof, share, z) {
  return GROUPS.map((g, k) => { const r = rateOf(g, age, prof); return 1 + (r * minutesX(r, share) + NOISE[k] * (z?.[k] ?? 0)) / 100; });
}

// ---------- his level ----------
/** Research 8.3: what the level weighs at each position (physical / technical / mental); keepers E. */
export const WEIGHTS = {
  f: { phys: 0.5, tech: 0.35, mind: 0.15 }, w: { phys: 0.55, tech: 0.3, mind: 0.15 }, cm: { phys: 0.3, tech: 0.35, mind: 0.35 },
  fb: { phys: 0.45, tech: 0.25, mind: 0.3 }, cb: { phys: 0.25, tech: 0.15, mind: 0.6 }, gk: { phys: 0.15, mind: 0.25, gk: 0.6 },
};
export const CLASS_NAME = { f: 'forward', w: 'winger', cm: 'central midfielder', fb: 'full back', cb: 'center back', gk: 'keeper' };
const POS_CLASS = { GK: 'gk', CB: 'cb', RB: 'fb', LB: 'fb', DM: 'cm', CM: 'cm', AM: 'cm', RM: 'w', LM: 'w', RW: 'w', LW: 'w', CF: 'f', SS: 'f' };
const ROLE_CLASS = { GK: 'gk', RCB: 'cb', LCB: 'cb', RB: 'fb', LB: 'fb', DM: 'cm', RCM: 'cm', LCM: 'cm', RW: 'w', LW: 'w', ST: 'f' };
// a man's class and level weights never change once he is made (the transfer market asks for them thousands of times
// a summer): kept per man
const CLS = new WeakMap(), COEF = new WeakMap();
/** His position class from where he plays most. */
export function classOf(p) {
  let k = CLS.get(p);
  if (k) return k;
  let best = null, bs = -1;
  for (const [x, v] of Object.entries(p.pos ?? {})) if (v > bs && POS_CLASS[x]) { bs = v; best = x; }
  k = best ? POS_CLASS[best] : ROLE_CLASS[p.role] ?? 'cm';
  CLS.set(p, k);
  return k;
}
const bucket = (g) => (g === 'speed' || g === 'sprints' ? 'phys' : g);
/** Per ability: the group multiplier (17 numbers, D.attrs order) that the engine and the card apply. */
export const devArr = (D, dv) => D.attrs.map((k) => dv[GI[groupOf(k)]]);
/** His abilities now: the pack's (or the academy's) times what changed since, 0.02-0.99. */
export const attrsNow = (D, p, dv) => (dv ? p.a.map((x, i) => clamp(x * dv[GI[groupOf(D.attrs[i])]], 0.02, 0.99)) : p.a);
/** His level now: the starting level moved by the mean change of each kind of ability, weighted for his position. */
export function levelNow(D, p, dv) {
  if (!dv) return p.level;
  // the change is linear in each group's multiplier: his weights per group are worked out once
  let w = COEF.get(p);
  if (!w || w.a !== p.a) {
    const W = WEIGHTS[classOf(p)], n = {};
    for (const k of D.attrs) { const b = bucket(groupOf(k)); n[b] = (n[b] ?? 0) + 1; }
    w = { a: p.a, g: GROUPS.map(() => 0) };
    D.attrs.forEach((k, i) => { const b = bucket(groupOf(k)); if (W[b]) w.g[GI[groupOf(k)]] += (W[b] * p.a[i]) / n[b]; });
    COEF.set(p, w);
  }
  let d = 0;
  for (let k = 0; k < w.g.length; k++) d += w.g[k] * (dv[k] - 1);
  return p.level + d;
}
/** Where his level goes from here with average minutes and no luck: the highest it reaches and at what age. */
export function project(D, p, dv, age, prof = STANDARD) {
  let m = [...dv], best = levelNow(D, p, m), at = age;
  for (let a = age; a < 38; a++) {
    m = m.map((x, k) => x * yearStep(a, prof, null, null)[k]);
    const l = levelNow(D, p, m);
    if (l > best) { best = l; at = a + 1; }
  }
  return { peak: best, at };
}

// ---------- the scout's band for his ceiling (research 12.3) ----------
/** prior: what a standard man of his age and level becomes; truth: what he will become; bias: the scouts' liking for his
 * type, fixed per save and position (N(0, 4)); zs: one standard normal per report. All in level x 100. Prior SD 10,
 * report noise SD 12: the band is the posterior's middle 80%, never one number. floor: his level now, which his best
 * cannot be under, so the posterior is cut there (without it 351 of the 405 bands at a Premier League start began
 * under the man's level: "Level 68 now ... reaching 53 to 70"). */
export function ceilingBand(prior, truth, bias, zs, floor = -Infinity) {
  const n = zs.length, prec = 1 / 100 + n / 144, w = n / 144 / prec, sd = 1 / Math.sqrt(prec);
  const xbar = n ? truth + bias + (12 * zs.reduce((s, z) => s + z, 0)) / n : prior;
  const mid = prior + w * (xbar - prior), cut = tail((floor - mid) / sd);
  // the level whose chance of being passed is p of the cut posterior's
  const at = (p) => { let lo = Math.max(floor, mid - 8 * sd), hi = Math.max(floor, mid) + 8 * sd; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (tail((m - mid) / sd) > p * cut) lo = m; else hi = m; } return (lo + hi) / 2; };
  // whole numbers on the card: the low end rounds up to his level (never "34.1 now ... reaching 34"), and the band
  // keeps two numbers when the cut leaves it narrow
  const lo = Math.max(Math.ceil(floor - 1e-6), Math.round(at(0.9)));
  return [lo, Math.max(lo + 1, Math.round(at(0.1)))];
}
/** The standard normal's upper tail (Abramowitz and Stegun 7.1.26, error under 1.5e-7). */
function tail(z) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const q = 0.5 * t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return z >= 0 ? q : 1 - q;
}

// ---------- contracts (P, the local Transfermarkt dump: men of the 2025/26 season by age on 1 August 2025, seasons left
// after that one, 0-5) ----------
const LEFT = {
  17: [27, 186, 289, 169, 71, 47], 18: [48, 262, 244, 213, 159, 34], 19: [72, 300, 343, 270, 168, 38], 20: [64, 332, 326, 299, 159, 37],
  21: [93, 380, 335, 294, 155, 36], 22: [84, 417, 352, 287, 155, 28], 23: [103, 368, 350, 241, 138, 20], 24: [111, 432, 358, 240, 113, 27],
  25: [92, 449, 347, 266, 97, 25], 26: [99, 434, 331, 189, 73, 18], 27: [114, 418, 277, 149, 62, 9], 28: [90, 408, 283, 143, 29, 5],
  29: [96, 341, 212, 84, 18, 3], 30: [62, 345, 183, 52, 9, 2], 31: [72, 298, 141, 31, 4, 0], 32: [69, 270, 124, 15, 1, 0],
  33: [54, 207, 69, 4, 1, 0], 34: [46, 167, 50, 4, 1, 0], 35: [37, 123, 21, 1, 1, 0], 36: [64, 169, 20, 2, 0, 0],
};
const row = (age) => LEFT[clamp(Math.round(age ?? 25), 17, 36)];
const pick = (w, u) => { const t = w.reduce((s, x) => s + x, 0); let s = 0; for (let k = 0; k < w.length; k++) { s += w[k] / t; if (u < s) return k; } return w.length - 1; };
/** A contract the pack does not know (or that ran out before the career): the seasons left after this one, 0-4, as for a
 * man a year younger a year earlier in the dump. */
export const leftDraw = (age, u) => pick(row((age ?? 25) - 1).slice(1), u);
/** A new deal's length, 1-5 seasons: P(L = r) from how many of his age have r seasons left and not r + 1. Under 18 it
 * is 3 seasons at most, as FIFA's transfer rules allow no longer (RSTP article 18.2); the dump's 17-year-olds (ages on 1
 * August) with 4 or 5 seasons left would have signed after turning 18 in the season. */
export const lengthDraw = (age, u) => { const r = row(age); return 1 + pick([1, 2, 3, 4, 5].map((k) => (age < 18 && k > 3 ? 0 : Math.max(0, r[k] - (r[k + 1] ?? 0)))), u); };
/** Whether he signs again (E): more likely if he trusts you, got the minutes his place in the squad promised (ratio of
 * his share to what he expected, capped at 1.2) and the older he is; 77% for an average man of 27. A teenager stays
 * at the club that raised him more often than a man in his early twenties stuck on the bench. */
export const acceptP = (trust, ratio, age) => 1 / (1 + Math.exp(-(1.2 + 2.5 * ((trust ?? 0.5) - 0.5) + 1.5 * (Math.min(ratio, 1.2) - 0.8) + ((age ?? 27) < 21 ? 0.2 : 0.08 * ((age ?? 27) - 27)))));

// ---------- retirement (P: a man's last season in the dump's leagues, seasons 2013-2023 so the next two show, by age
// (30-31, 32-33, 34-35, 36 and over), keeper or outfield, and his league minutes: falling (under 70% of the season
// before, which had 900+; 446 outfield men at 34-35), a regular (60% of his club's league minutes; 333), steady (the
// rest; 212) or fringe (under 900 the season before; 239); less the exits at 28-29 of the same kind, who move rather
// than stop (E). Keepers stop later and a regular rarely stops; their other kinds are pooled, being few) ----------
const RET = {
  out: { falling: [0.081, 0.199, 0.347, 0.429], steady: [0.081, 0.165, 0.301, 0.353], regular: [0.028, 0.077, 0.143, 0.208], fringe: [0.048, 0.15, 0.262, 0.418] },
  gk: { other: [0.048, 0.096, 0.206, 0.314], regular: [0.031, 0.042, 0.067, 0.253] },
};
/** His season as the retirement table reads it: his league minutes, the season before's (null: not with you then) and
 * the club's whole season in minutes. */
export const minutesKind = (min, pm, full) => (pm != null && pm < 900 ? 'fringe' : pm != null && min < 0.7 * pm ? 'falling' : min >= 0.6 * full ? 'regular' : 'steady');
/** A man the career follows, at the end of a season at this age, by the kind of season he had. */
export function retireP(age, kind, gk = false) {
  if (age == null || age < 30) return 0;
  const k = age <= 31 ? 0 : age <= 33 ? 1 : age <= 35 ? 2 : 3;
  return gk ? RET.gk[kind === 'regular' ? 'regular' : 'other'][k] : RET.out[kind][k];
}
/** A man at another club, by age alone. */
export const retireOtherP = (age) => (age == null || age < 30 ? 0 : [0.1, 0.13, 0.17, 0.2, 0.26, 0.31, 0.35, 0.38, 0.42][age - 30] ?? 0.45);
/** After an ACL: 15.65% gone within five seasons (P, research 11.3), about 3.3% a season on top. */
export const ACL_RETIRE = 0.033;

// ---------- his change in words ----------
export const WORDS = {
  speed: ['a yard quicker', 'slower over 40 m'], sprints: ['more sprints in him late on', 'fewer sprints in him late on'],
  phys: ['sharper off the mark', 'a step slower off the mark'], tech: ['cleaner on the ball', 'rustier on the ball'],
  mind: ['reads the game better', 'a beat slower to read the game'], gk: ['a safer pair of hands', 'less sure in goal'],
};
/** Changes worth a word: half a point of speed, two of repeat sprints, one of the rest (E). */
export const SEEN = { speed: 0.005, sprints: 0.02, phys: 0.01, tech: 0.01, mind: 0.01, gk: 0.01 };
