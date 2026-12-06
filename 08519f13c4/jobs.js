// Job offers and moving clubs (career stage 3c). Pure functions over plain data (no DOM, no career state); career.js
// calls them at each season's end and each week a sacked coach waits. The rates are measured on the local
// Transfermarkt games (manager names per match, 14 top flights, 2,846 club-seasons 2013-2024,
// ~/coach-sim-work/s3c/scripts/coaches.py) and the published studies in ~/coach-sim-work/s3c/research/jobs-shootouts.md.
// (P) published or measured at source, (F) fitted on careercheck's automatic careers, (E) our estimate.

/** A sacked coach's chance of an offer in a week, before his record moves it (F: 0.022 puts 41% back in a job within a
 * year and 63% within two, 104 careers of 10 seasons on fast-forward, four sets of 26 seeds, v1.1; against 42% and 60%
 * measured for mid-season leavers who reappear in the dump's top flights, P; Bridgewater's average wait of 1.5 years, P,
 * is for all four English divisions. The 0.016 fitted in stage 3c had slipped to 34% and 53% as the seasons around it
 * changed). Moved by his record: REC per point of `record`. */
export const WEEK = 0.022;
/** Offers when a season ends, for a coach in a job (F: 0.22 gives 0.21-0.24 offers a season's end and 0.083-0.095
 * moves with the assistant taking any better club; the dump's summer moves straight to another top-flight club are
 * 0.078 a club-season, P, a floor since moves to leagues outside the dump are missed; 74% of quits fall in the
 * off-season, P, Bryson et al.). */
export const END = 0.22;
export const REC = 1.2;
/** How far a club's level may sit from what his record earns (level units, sd; E, F with earns: next clubs 40-43%
 * higher, 13-16% within 0.005, 41-47% lower on fast-forward, against 45%, 25% and 30% in the dump, P, where moves down a
 * division go unseen, so its lower share is a floor). */
export const SPREAD = 0.018;
/** A season's mark in the record: places beaten the aim by, over the league's size, plus cup rounds past the cup aim
 * (a quarter as much each, E), less 0.6 for a sacking (E: 49% of first-time English managers never got another job,
 * P, LMA; a sacking is the record's heaviest line). Most recent seasons count most (half-life of a season, E). */
export function record(seasons) {
  let s = 0, w = 0;
  seasons.slice(-4).reverse().forEach((x, k) => {
    // a season from an older save has no aim kept: only its sacking counts
    const v = (x.aimL != null && x.pos != null ? (x.aimL - x.pos) / Math.max(1, x.n ?? 20) : 0) + 0.25 * ((x.cup ?? 0) - (x.cupAim ?? 0)) / 4 - (x.sacked ? 0.6 : 0);
    const wt = 0.5 ** k;
    s += wt * v; w += wt;
  });
  return w ? s / w : 0;
}
/** The level of club his record earns: his last club's, moved by the record (F: 0.03 a point of record; at 0.1 a sacked
 * coach's next club was lower 61% of the time, against 30% in the dump, P). */
export const earns = (lastLevel, rec) => lastLevel + 0.03 * rec;
const gauss = (rnd) => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
/** One offer: a club near the level he earns, from a club with the job open (any of the 26 leagues; his own club and
 * clubs he left in his last three jobs out). clubs: [{name, league, level}]. */
export function pick(rnd, clubs, target, skip = new Set()) {
  const want = target + SPREAD * gauss(rnd), pool = clubs.filter((c) => !skip.has(c.name));
  if (!pool.length) return null;
  // the nearest few, then one of them by chance: two clubs of the same level are equally likely to call
  const near = [...pool].sort((a, b) => Math.abs(a.level - want) - Math.abs(b.level - want)).slice(0, 4);
  return near[Math.floor(rnd() * near.length)];
}
/** Poisson count. */
function count(rnd, lam) { const L = Math.exp(-lam); let k = 0, p = rnd(); while (p > L) { k++; p *= rnd(); } return k; }
/** The offers at a season's end for a coach in a job (0, 1 or more, different clubs). */
export function endOffers(rnd, { clubs, lastLevel, rec, skip }) {
  const n = Math.min(3, count(rnd, END * Math.exp(REC * rec))), out = [], seen = new Set(skip);
  for (let i = 0; i < n; i++) { const c = pick(rnd, clubs, earns(lastLevel, rec), seen); if (c) { out.push(c); seen.add(c.name); } }
  return out;
}
/** A week out of work: an offer or none. */
export function weekOffer(rnd, { clubs, lastLevel, rec, skip }) {
  return rnd() < Math.min(0.5, WEEK * Math.exp(REC * rec)) ? pick(rnd, clubs, earns(lastLevel, rec), new Set(skip)) : null;
}
/** The budget band in words: the club's strength rank in its league stands for its wage bill (E: the pack holds no
 * budgets; across top flights wages and table place go together, research 2.5). */
export function budgetWords(rank, n) {
  const f = (rank - 1) / Math.max(1, n - 1);
  return f < 0.15 ? 'one of the biggest budgets in the league' : f < 0.4 ? 'a budget in the top half' : f < 0.7 ? 'a mid-table budget' : 'one of the smallest budgets in the league';
}
/** Whether the assistant (fast-forward, the checks) would take it: a club at least a little better than the one he
 * has, or any job when he has none. */
export const wouldTake = (offerLevel, nowLevel) => nowLevel == null || offerLevel > nowLevel + 0.005;
