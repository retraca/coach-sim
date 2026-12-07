// Cards and suspensions (v1.1 row 15): each competition's rules and the card rates, as pure data and functions (no
// DOM, no career state; career.js keeps the counts and the bans). The rules: research/15-cards-and-suspensions.md,
// its final table (26 top flights, their cups, the club cups); one yellow counter per competition and phase, wiped at
// the season's end. (P) published, (S) secondary, (E) our estimate.

/** Per team-match: yellows, straight reds, second-yellow dismissals. Default: Wyscout 2017/18 over its leagues (P as
 * a mean, E for any one league: no per-league table could be read, research 15 Calibration). The Premier League's
 * own 2022/23 totals (P: 1,374 yellows, 17 straight reds, 13 second yellows in 760 team-matches); Ligue 1's 66 reds
 * in 612 team-matches of 2024/25 (P), split as Wyscout splits them (E). */
export const RATES = {
  '': { y: 1.92, sr: 0.047, y2: 0.044, m: 'E (Wyscout 2017/18 mean)' },
  'Premier League': { y: 1.81, sr: 0.022, y2: 0.017, m: 'P (2022/23)' },
  'Ligue 1': { y: 1.92, sr: 0.056, y2: 0.052, m: 'reds P (2024/25), split and yellows E' },
};
/** careercheck: the research's model ran every rule set on the Wyscout rates; set rates to '' to read a league on them;
 * off: no cards from rates (what they move). */
export const OPT = { rates: null, off: false };
export const ratesOf = (league) => RATES[OPT.rates ?? league] ?? RATES[''];
/** Yellows and reds (all dismissals) a 90 by place (E, research 15: the order from two studies, scaled so an eleven
 * totals about 1.9 yellows and .09 reds a match). */
const POS = { GK: [0.05, 0.004], CB: [0.2, 0.012], FB: [0.18, 0.008], CM: [0.24, 0.01], W: [0.14, 0.005], ST: [0.13, 0.006] };
export const posOf = (l) => (/GK/.test(l) ? 'GK' : /CB$/.test(l) ? 'CB' : /^[LR]W?B$/.test(l) ? 'FB' : /(DM|CM)$/.test(l) ? 'CM' : /^(AM|[LR]W|[LR]M)$/.test(l) ? 'W' : 'ST');
/** A man's card-proneness (E: the research model's lognormal spread, sd .55, mean 1), fixed by his id. */
const h01 = (s) => { let x = 2166136261; for (const ch of String(s)) x = Math.imul(x ^ ch.charCodeAt(0), 16777619); return ((x >>> 0) + 0.5) / 4294967296; };
export function prone(id) {
  const z = Math.sqrt(-2 * Math.log(h01(`pr:${id}`))) * Math.cos(2 * Math.PI * h01(`pz:${id}`));
  return Math.exp(0.55 * z - 0.55 ** 2 / 2);
}
/** One man's cards in a match from rates: 'y' a yellow, '2y' sent off for a second, 'r' a straight red, or null.
 * u(k): his dice. min: his minutes; l: his place's label; league: the rates'. A chance per match, not a hazard, so a
 * league's men average its rate. A booked man's second yellow at the league's ratio of second yellows to yellows (E). */
export function cardOf(id, l, min, league, u) {
  if (!(min > 0) || OPT.off) return null;
  const R = ratesOf(league), [y, r] = POS[posOf(l)], k = prone(id) * (min / 90), all = R.sr + R.y2;
  if (u(0) < Math.min(0.5, r * (R.sr / 0.091) * k)) return 'r';
  if (u(1) >= Math.min(0.9, y * (R.y / 1.92) * k)) return null;
  return u(2) < Math.min(0.5, (R.y2 / R.y) * (prone(id) / PRONE_BOOKED)) ? '2y' : 'y';
}
/** The mean proneness of a booked man (E[p^2]/E[p] for the lognormal, exp(.55^2)), so a league's booked men take its
 * second yellows at its rate. */
const PRONE_BOOKED = Math.exp(0.55 ** 2);

// ---------- the rules ----------
/** Yellow steps: at [[count, matches, by the club's league match n or null]], then a one-match ban every `every`
 * yellows after the last (0: none). */
const every = (k) => ({ at: [[k, 1, null]], every: k });
const from = (ns, k) => ({ at: ns.map((n) => [n, 1, null]), every: k });
const ENG = { at: [[5, 1, 19], [10, 2, 32], [15, 3, null]], every: 0 };
/** A straight red's ban in matches: the research's expected ban under each code on the Premier League's 2022/23 mix of
 * offenses, rounded (England 2.6: 3, Turkey 2.9: 3, Scotland 1.8: 2), the default 2 (E); a second yellow's 1 (P). */
const T_ENG = 3, T_SCO = 2, T_TUR = 3, T_E = 2;
/** The leagues: y their yellow steps (mark), cup the domestic cup's (null: the league's, its own counter, E), cupWipe
 * the cup round after which its yellows go (quarter-finals), dom: one counter for league and cup (France), red: a
 * red's ban covers league and cup ('dom', England) or its own competition, t: a straight red's ban, reset: the
 * league's phases that start the yellows again. Repeat dismissals add nothing (E: the first version keeps it simple). */
const LG = {
  'Premier League': { y: ENG, cup: from([2], 2), cupWipe: true, red: 'dom', t: T_ENG, m: 'P' },
  'La Liga': { y: every(5), cup: every(3), cupWipe: true, t: T_E, m: 'P' },
  'Serie A': { y: { at: [5, 10, 14, 17, 19].map((n) => [n, 1, null]), every: 1 }, cup: every(2), t: T_E, m: 'P (2020 text)' },
  Bundesliga: { y: every(5), cup: every(5), t: T_E, m: 'P' },
  'Ligue 1': { y: every(5), dom: true, red: 'dom', t: T_E, m: 'P; reds over league and cup E' },
  Eredivisie: { y: from([5], 2), cup: { at: [[2, 1, null], [4, 1, null]], every: 0 }, reset: 'po', t: T_E, m: 'P/S' },
  'Primeira Liga': { y: from([5], 4), t: T_E, m: 'S/E' },
  'Brasileirão': { y: every(3), t: T_E, m: 'S' },
  'Liga Profesional': { y: every(5), reset: 'tko', t: T_E, m: 'P' },
  MLS: { y: from([5, 8, 11, 13], 2), reset: 'po', t: T_E, m: 'P (no good-behavior refund)' },
  'Liga MX': { y: every(5), reset: 't', t: T_E, m: 'S/E' },
  'J1 League': { y: every(4), t: T_E, m: 'S/E' },
  HNL: { y: every(5), t: T_E, m: 'E' },
  Ekstraklasa: { y: every(4), t: T_E, m: 'S' },
  Superliga: { y: every(5), t: T_E, m: 'E (its points system not modeled)' },
  Allsvenskan: { y: from([3], 2), t: T_E, m: 'S' },
  'Süper Lig': { y: every(4), t: T_TUR, m: 'S' },
  'Russian Premier League': { y: every(4), t: T_E, m: 'S' },
  'Austrian Bundesliga': { y: from([5], 4), t: T_E, m: 'P' },
  'Swiss Super League': { y: every(4), t: T_E, m: 'E' },
  Eliteserien: { y: every(4), t: T_E, m: 'S' },
  'Czech First League': { y: every(5), t: T_E, m: 'E' },
  'Saudi Pro League': { y: every(5), t: T_E, m: 'E' },
  'Super League Greece': { y: every(5), t: T_E, m: 'E' },
  'Pro League': { y: every(5), t: T_E, m: 'E' },
  'Scottish Premiership': { y: { at: [[6, 1, 19], [12, 2, null], [18, 3, null]], every: 0 }, cup: every(2), cupWipe: true, t: T_SCO, m: 'P' },
};
const LG0 = { y: every(5), t: T_E, m: 'E' };
/** The club cups (UEFA's and the other confederations'): the default steps, every 5 yellows a match, and a straight
 * red 2 (E: their own steps and phase wipes are left for later). */
const CUP0 = { y: every(5), t: T_E };
export const leagueRules = (league) => LG[league] ?? LG0;
/** A fixture's competition: 'lg' (the league, its play-offs too), 'cup' (the domestic cup), 'eu', or 'cc:<key>'. */
export const compOf = (f) => (f.eu ? 'eu' : f.cc ? `cc:${f.cc}` : f.cup != null ? 'cup' : 'lg');
/** Whether a ban's scope covers a competition: its own, or 'dom', the league and the domestic cup. */
export const covers = (scope, comp) => scope === comp || (scope === 'dom' && (comp === 'lg' || comp === 'cup'));
/** What the rules are for a fixture of season S in a league (div 2: England's second tiers cut at match 37, P):
 * {y: steps, key: the yellow counter, ys: a yellow ban's scope, rs: a red's, t: a straight red's ban}. */
export function rulesOf(S, f, league, div = 1) {
  const comp = compOf(f), L = leagueRules(league);
  if (comp !== 'lg' && comp !== 'cup') return { comp, y: CUP0.y, key: comp, ys: comp, rs: comp, t: CUP0.t };
  const rs = L.red === 'dom' ? 'dom' : comp;
  if (comp === 'cup') {
    const n = S.cup?.rounds?.length ?? 0, qf = S.cup?.rounds?.findIndex((r) => /quarter/i.test(r.name)) ?? -1;
    if (L.dom) return { comp, y: L.y, key: 'dom', ys: 'dom', rs, t: L.t };
    const wipe = L.cupWipe && (qf >= 0 ? f.cup > qf : f.cup > n - 3);
    return { comp, y: L.cup ?? L.y, key: `cup:${wipe ? 1 : 0}`, ys: 'cup', rs, t: L.t };
  }
  const st = S.stages?.[f.st], ko = st && st.kind !== 'rr' && st.kind !== 'split' && st.kind !== 'div' && st.kind !== 'groups';
  const ph = L.reset === 'po' ? (ko ? 1 : 0) : L.reset === 't' ? st?.t ?? 0 : L.reset === 'tko' ? `${st?.t ?? 0}.${ko ? 1 : 0}` : 0;
  const y = div > 1 && L.y === ENG ? { ...ENG, at: ENG.at.map(([n, b, by]) => [n, b, by === 32 ? 37 : by]) } : L.y;
  return { comp, y, key: L.dom ? 'dom' : `lg:${ph}`, ys: L.dom ? 'dom' : 'lg', rs, t: L.t };
}
/** The ban a yellow brings, the man's count now n in the competition and the club's league match number mno: 0 for
 * none. */
export function yellowBan(y, n, mno = 0) {
  for (const [k, b, by] of y.at) if (n === k) return by == null || mno <= by ? b : 0;
  const [k0] = y.at.at(-1);
  return y.every && n > k0 && (n - k0) % y.every === 0 ? 1 : 0;
}
/** A competition's name for the words: "the league", "the FA Cup", "the Champions League". */
export function compName(S, comp) {
  if (comp === 'lg') return 'the league';
  if (comp === 'dom') return `the league and ${S.cup?.name ? `the ${S.cup.name}` : 'the cup'}`;
  if (comp === 'cup') return S.cup?.name ? `the ${S.cup.name}` : 'the cup';
  if (comp === 'eu') return S.eu?.name ? `the ${S.eu.name}` : 'Europe';
  const U = S.cc?.find((x) => `cc:${x.key}` === comp);
  return U ? `the ${U.name}` : 'the cup';
}
/** One counted card on a man's book (his yellows this season by counter key): the ban it brings, {n matches, scope,
 * why, count} or null. kind 'y', '2y' or 'r'; mno the club's league match number. Two yellows in one match are not
 * counted (P: the common rule); a straight red after a yellow keeps the yellow. */
export function book(R, bk, kind, mno) {
  if (kind === 'y') {
    const n = (bk[R.key] = (bk[R.key] ?? 0) + 1), b = yellowBan(R.y, n, mno);
    return b ? { n: b, scope: R.ys, why: 'y', count: n } : null;
  }
  return { n: kind === '2y' ? 1 : R.t, scope: R.rs, why: kind };
}
