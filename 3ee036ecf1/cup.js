// The domestic cup (career stage 3c): the draw, the ties, extra time and the shootout. Pure functions over plain
// data (no DOM, no career state); careercheck.mjs checks them. The cups' formats and draw pools come in the pack
// (`cups`, tools/players/cup_squads.py from each cup's Wikipedia articles); the shootout is fitted to published kicks.
// (P) published, (F) fitted on our checks, (E) our estimate.

// ---------- the shootout ----------
/** A kick's chance by the taker's line (P: 74.7% forwards, 74.4% midfielders, 67.6% defenders and keepers over
 * UEFA shootouts 2012-23; all kicks 74.92%, 18,903 kicks, Arrondel et al. via the research note
 * ~/coach-sim-work/s3c/research/jobs-shootouts.md). */
export const KICK = { F: 0.747, M: 0.744, D: 0.676, G: 0.676 };
/** A man who seldom takes penalties scores about 4.5 points less than one who often does (P, same note): the pack's
 * penalty habit (tend.pk over his role's rate) splits the men either side of that gap (E). */
export const HABIT = 0.045;
/** How much his finishing and composure against the keeper's reach and handling move the chance (E, F: sized so that
 * a shootout between two clubs of a league converts inside the published 70-78%, careercheck). */
export const SKILL = 0.35;
/** Where a keeper of a club stands against its takers (F: 0.11 puts the pack's shootouts at the published 74.9%). */
export const KEEPER = 0.11;
const clip = (x, a, b) => Math.max(a, Math.min(b, x));
const lineOf = (role) => (role === 'GK' ? 'G' : /ST|W|AM|F/.test(role) ? 'F' : /CB|B$|WB/.test(role) ? 'D' : 'M');
/** takers: [{id, name, role, fin, comp, pk}] (abilities on the pack's 0-1 scale; pk his penalty habit, 1 the role's
 * rate); keeper: {reach, hand}. The keeper's mean is set against the takers' (both about the level of the club). */
export function kickP(t, keeper) {
  const skill = (t.fin + t.comp) / 2 - ((keeper.reach + keeper.hand) / 2 - KEEPER);
  return clip(KICK[lineOf(t.role)] + (t.pk > 1.5 ? HABIT / 2 : -HABIT / 2) + SKILL * skill, 0.45, 0.93);
}
/** The order a coach (or his assistant) picks: the habitual takers first, then the best finishers; the keeper last. */
export function takerOrder(men) {
  const score = (t) => (t.role === 'GK' ? -9 : 0) + (t.pk > 1.5 ? 1 : 0) + (t.fin + t.comp) / 2;
  return [...men].sort((a, b) => score(b) - score(a));
}
/** Five kicks each, then sudden death; the side that kicks first by a coin toss (P: the first side wins 50.2% of
 * 7,116 shootouts, no real edge). Ends as soon as one side cannot be caught. rnd: () => [0, 1). */
export function shootout(rnd, home, away, kh, ka) {
  const first = rnd() < 0.5 ? 0 : 1, sides = [takerOrder(home), takerOrder(away)], keep = [ka, kh], g = [0, 0], n = [0, 0], kicks = [];
  for (let k = 0; k < 60; k++) {
    const s = (first + k) % 2, list = sides[s], t = list[n[s] % list.length], p = kickP(t, keep[s]), roll = rnd();
    const scored = roll < p;
    kicks.push({ side: s, id: t.id, name: t.name, scored, saved: !scored && roll < p + (1 - p) * 0.6 }); // 60% of failures saved (P: 14.97 v 10.11)
    if (scored) g[s]++;
    n[s]++;
    const left = (x) => Math.max(0, 5 - n[x]);
    if (n[0] <= 5 && n[1] <= 5) { if (g[0] + left(0) < g[1] || g[1] + left(1) < g[0]) break; }
    else if (n[0] === n[1] && g[0] !== g[1]) break;
    if (n[0] === 5 && n[1] === 5 && g[0] !== g[1]) break;
  }
  return { pen: g, first, kicks };
}
/** The men a side takes into a shootout from the pack and their abilities now. */
export function takersOf(D, ids, lv = (p) => p.a) {
  const at = D.attrs.indexOf.bind(D.attrs), fi = at('finishing'), co = at('composure'), re = at('gk_reach'), ha = at('gk_handling');
  const men = ids.map((id) => D.byId.get(Number(id))).filter(Boolean).map((p) => { const a = lv(p); return { id: p.id, name: p.name, role: p.role, fin: a[fi], comp: a[co], pk: p.tend?.[9] ?? 1, reach: a[re], hand: a[ha] }; });
  const gk = men.find((m) => m.role === 'GK') ?? { reach: 0.4, hand: 0.4 };
  return { men, keeper: { reach: gk.reach, hand: gk.hand } };
}

// ---------- extra time ----------
/** The goal model for a match from club strength: Poisson goals a side at base * exp(k * (strength gap) +- home edge).
 * europe: on the European scale (career.js EU: one unit 0.045 of level, 110.7 Club Elo), for European nights and any
 * cup between clubs of different countries. league: on a league's own scale (career.js strengths: an eleven's mean
 * level against the league's, in units of its players' spread), for its league, its cups, its second tier and
 * play-offs (tiers.js). league fitted 6 Dec 2026 on careercheck's ten seasons of 13 leagues against the real top
 * flights (football-data.co.uk copies, 11 of these leagues, 2012/13-2024/25): points a game from one season to the next
 * correlate r .760 over the clubs in both, spread sd .461, the top three 2.14 and the bottom three .81 a game, 2.78 goals
 * a match. The European values (.25, 1.4) left the tables flat once clubs went up and down (v1.1 row 9): sd .388, r
 * .658, the top three 1.95 to 2.0; .32 and 1.33 give sd .414 (.489 in the first season, its real squads), r .726, 2.80
 * goals, and careercheck's r .754 once the lifts were refit for it (tiers.js LIFT). */
export const GOALS = { europe: { k: 0.25, base: 1.4 }, league: { k: 0.32, base: 1.33 } };
/** Thirty minutes from club strength: the 90-minute rates (GOALS) for a third of the time (E: no published rate for
 * extra time that we read). poisson: (lambda) => goals. */
export const extraTime = (poisson, sh, sa, m = GOALS.europe) => [poisson((m.base * Math.exp(m.k * (sh - sa) + 0.1)) / 3), poisson((m.base * Math.exp(m.k * (sa - sh) - 0.1)) / 3)];

// ---------- the draw ----------
/** A round's ties from the clubs in it, drawn at random; who is at home: `drawn` (the first out of the hat), `lower`
 * (the side from the lower division, as the Copa del Rey and the Coupe de France rule), or both for two legs.
 * tier: club -> its division (1 the top flight). Returns [[home, away], ...]; an odd club out goes through alone. */
export function draw(rnd, clubs, { home = 'drawn', tier = () => 1, apart = null } = {}) {
  const a = [...clubs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  // apart: the top flight's clubs kept apart in this round (a seeded round: each meets a lower side while there are any)
  if (apart) {
    const top = a.filter((x) => tier(x) === 1), low = a.filter((x) => tier(x) !== 1), out = [];
    while (top.length && low.length) out.push([top.pop(), low.pop()]);
    const rest = [...top, ...low];
    for (let i = 0; i + 1 < rest.length; i += 2) out.push([rest[i], rest[i + 1]]);
    return { ties: out.map(([x, y]) => venue(x, y, home, tier, rnd)), bye: rest.length % 2 ? rest.at(-1) : null };
  }
  const ties = [];
  for (let i = 0; i + 1 < a.length; i += 2) ties.push(venue(a[i], a[i + 1], home, tier, rnd));
  return { ties, bye: a.length % 2 ? a.at(-1) : null };
}
function venue(x, y, home, tier, rnd) {
  if (home === 'lower' && tier(x) !== tier(y)) return tier(x) > tier(y) ? [x, y] : [y, x];
  return [x, y];
}
/** How many rounds a club of strength rank `rank` of n should get through (the board's cup aim, E: the top two to
 * the final, the top fifth to the semi-finals, the top half to the quarter-finals, the rest one round). rounds: the
 * cup's rounds from the one the club enters. */
export function cupAim(rank, n, rounds) {
  const R = rounds.length, want = rank <= 2 ? R - 1 : rank <= Math.ceil(n / 5) ? R - 2 : rank <= Math.ceil(n / 2) ? R - 3 : 1;
  const at = clip(want, 1, R - 1); // reaching round `at` (0-based): winning `at` ties
  const name = rounds[at]?.name ?? 'the final';
  return { at, short: rank <= 2 ? 'a cup final' : `the ${name.toLowerCase()}`, say: rank <= 2 ? 'Reach the final.' : `Reach the ${name.toLowerCase()}.` };
}
