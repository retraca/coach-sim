// Career mode: the coach takes a real club through its league, week by week and season after season. Plain data and
// numbers only (no DOM), so node can play whole seasons headless (careercheck.mjs). Formulas and their sources:
// ~/coach-sim-work/research/career-mode-2026-12.md section 4; "E" marks a number we chose rather than measured.
import { ASKS } from './asks.js';
import { HABITS, emptyTeam, fillBench, fillSlots, fit, fromClub, labels, suit, xiLevel } from './team.js';
import * as G from './growth.js';
import * as M from './market.js';
import * as SE from './season.js';
import * as F from './formats.js';
import * as K from './cup.js';
import * as J from './jobs.js';
import * as I from './intl.js';
import * as T2 from './tiers.js';
import * as CD from './cards.js';
import * as CC from './ccup.js';

export const SCHEMA = 9; // 2: injuries (stage 1); 3: confidence, trust, promises and the board (stage 2); 4: seasons that change the squad (stage 3a); 5: transfers, loans and the windows (stage 3b); 6: real formats, cups, offers and chemistry (stage 3c); 7: second tiers, promotion and relegation (v1.1 row 9); 8: the other clubs' men out (v1.1 row 13); 9: cards and bans (v1.1 row 15); load() migrates 1-8
export const SLOTS = [1, 2, 3];

// ---------- principles ----------
/** The engine's six principles (mastery[6] in crates/sim/src/setup.rs) in plain words. k: pressing and unit work take
 * 1.5 times as long to learn as a passing principle, off-the-ball runs 1.25 (design/unknowns/00-SUMMARY.md:38). */
export const PRINCIPLES = [
  { name: 'pressing their full back', k: 1.5 },
  { name: 'finding the free man', k: 1 },
  { name: 'third-man runs', k: 1.25 },
  { name: 'stepping up together', k: 1.5 },
  { name: 'winning it back at once', k: 1.5 },
  { name: 'the mid block', k: 1.5 },
];
/** Which principles each answer leans on, read from where the engine switches them on: the jump and the hunt switch
 * on P1 and P5 (world.rs), a forward pass past 35 m starts a third-man run (P3), a back pass or a clearance cues the
 * step-up (P4), the drop is the mid block (P6) and a first touch in a new possession looks for the free man (P2). An
 * answer that leans on two splits its weight; shots, staying up front and set pieces lean on none. */
const ASK_P = {
  goal_kicks: { 1: [1] }, exit: { 1: [1, 2], 2: [1], 3: [2] }, stay_back: [4], touchline: [1], wide_ball: [2], box: [2],
  touches: { 1: [1, 2], 2: [1] }, lost: { 1: [4], 2: [4, 5], 3: [5] }, foul: [4],
  meet: { 1: [0], 2: [0], 3: [5], 4: [5], 5: [5] }, line: { 1: [3], 2: [3], 3: [5] }, block: [5], show: [5], marking: [0],
  jump: [0], six: [0], duel: { 1: [3], 2: [5] }, won: { 1: [2], 2: [1], 3: [2] }, cue: [0], free: [0],
};
/** How much the plan leans on each principle: 1 an ask, 2 a starred one; the habits are always on, so they get .5. */
export function weights(team) {
  const w = HABITS.map((on) => (on ? 0.5 : 0));
  for (const a of ASKS) {
    const v = team.plan?.[a.k], m = ASK_P[a.id], ps = v ? (Array.isArray(m) ? m : m?.[v]) : null;
    if (!ps) continue;
    for (const k of ps) w[k] += (team.key?.includes(a.k) ? 2 : 1) / ps.length;
  }
  return w;
}

// ---------- small helpers ----------
const DAY_MS = 864e5;
export const dayOf = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
const parts = (day) => { const t = new Date(day * DAY_MS); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), w: t.getUTCDay() }; };
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dateText = (day, hour) => { const p = parts(day); return `${WD[p.w]} ${p.d} ${MON[p.m - 1]}${hour == null ? '' : `, ${hour}:00`}`; };
/** The date with its year, for a wait that can run past a season (v1 QA: "156 weeks out of work, Wed 25 Dec"). */
export const dateYear = (day) => `${dateText(day)} ${parts(day).y}`;
/** An inbox date: with its year when it is from before this season (its first round less the week the coach arrives
 *  before it), so two years out of work show (v1.1 QA: "Sat 19 Feb" for an offer 51 weeks after "Sat 27 Feb"). */
export const inboxDate = (c, day) => (c.season?.rounds?.length && day < Math.min(...c.season.rounds.map((r) => r.day)) - 7 ? dateYear(day) : dateText(day));
export const weekday = (day) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][parts(day).w];
const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const step = (s) => { let t = (s = (s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296]; };
function mulberry(seed) { let s = seed >>> 0; return () => { let x; [s, x] = step(s); return x; }; }
/** The career's own dice: its state is saved, so a reload rolls the same results. */
function rand(c) { let x; [c.rng, x] = step(c.rng); return x; }
const hash = (s) => { let x = 2166136261; for (const ch of String(s)) x = Math.imul(x ^ ch.charCodeAt(0), 16777619); return (x >>> 0) / 4294967296; };
export const surname = (n) => { const w = n.split(' '); return w.length > 1 ? (/^(j[uú]nior|jr\.?)$/i.test(w[1]) ? w[0] : w.slice(1).join(' ')) : n; };
// saved ids are object keys, so strings; the pack's are numbers
const who = (D, id) => D.byId.get(Number(id));
const names = (D, ids) => { const n = ids.map((id) => surname(who(D, id)?.name ?? '?')); return n.length > 3 ? `${n.slice(0, 3).join(', ')} and ${n.length - 3} more` : n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0] ?? ''; };

// ---------- leagues and the calendar ----------
/** Start Saturdays, from the 2026/27 (or calendar 2027) season articles (research 2.5); each league's format (splits,
 * play-offs, short tournaments) is in formats.js. Where the date has no source, the note says so. `end`: the league's
 * last table round, P from the same articles (research 2.5) or E (an August-to-May league in mid or late May; a
 * calendar-year league from its last seasons without a World Cup); the rounds spread to it (season.js plan). No end:
 * the rounds go as soon as the Saturdays allow (Apertura and Clausura leagues, MLS). */
export const LEAGUES = {
  'Premier League': { start: '2026-08-22', end: '2027-05-30' },
  'La Liga': { start: '2026-08-15', end: '2027-05-23', note: 'Start date assumed.' }, // end E
  'Serie A': { start: '2026-08-22', end: '2027-05-30' },
  Bundesliga: { start: '2026-08-29', end: '2027-05-22', breaks: [[1220, 109]] },
  'Ligue 1': { start: '2026-08-22', end: '2027-05-29' },
  'Pro League': { start: '2026-07-25', end: '2027-05-16', note: 'Start date assumed.' }, // end E
  'Primeira Liga': { start: '2026-08-08', end: '2027-05-16', note: 'Start date assumed.' }, // end E
  // P (research/11 4.4): no round in FIFA's windows, and 41 days off in 2027 for the Women's World Cup in Brazil (24 June to
  // 25 July); the 41 days are E, 21 June to 31 July, ending a week after the final
  // the 2030 World Cup (research 14 section 3.2, P from 2026: from the weekend before the release to the Thursday before
  // the final)
  'Brasileirão': { start: '2027-01-27', end: '2027-12-01', breaks: [[621, 731, 2027, "the Women's World Cup break"], [527, 717, 2030, 'the World Cup break']] },
  Eredivisie: { start: '2026-08-08', end: '2027-05-16', note: 'Start date assumed.' }, // end E
  // the 2030 World Cup and the Copas: no round from the weekend after the release to the Thursday after the final
  // (research 14 section 3.2, P from 2024 and 2026); the Copas of 2028, 2032 and 2036 fall inside the gap between the
  // Apertura and the Clausura, so theirs only name it
  'Liga Profesional': { start: '2027-01-23', breaks: [[605, 712, 2028, 'the Copa América break'], [603, 724, 2030, 'the World Cup break'], [607, 714, 2032, 'the Copa América break'], [609, 716, 2036, 'the Copa América break']] },
  MLS: { start: '2027-02-20', breaks: [[1213, 206]] }, // the winter break of the July-to-May seasons from 2027/28 (P: mid December to early February; the days E)
  'Liga MX': { start: '2026-07-18' },
  // the winter break from mid-December (E) to 13 February (P: 2027's restart, research 14 section 3.1); in 2030 the last
  // round before the World Cup's release on 27 May (E: it fell on 1 June)
  'J1 League': { start: '2026-08-08', end: '2027-06-06', note: 'Assumed double round robin and start date.', breaks: [[1214, 212], [213, 221, 2035, 'the World Cup break'], [527, 731, 2030, 'the World Cup break']] }, // end P (research/11 4.7)
  HNL: { start: '2026-08-01', end: '2027-05-23', legs: 4, breaks: [[1221, 122]] }, // end E
  Ekstraklasa: { start: '2026-07-25', end: '2027-05-22', breaks: [[1220, 130]] },
  Superliga: { start: '2026-07-25', end: '2027-05-30', breaks: [[1207, 212]] },
  // the Euros and the 2030 World Cup: no round from the release Monday for about five weeks, to around the
  // quarter-finals (research 14 section 3.2; 2026's back on 3 July, P)
  Allsvenskan: { start: '2027-04-03', end: '2027-11-07', breaks: [[529, 630, 2028, 'the European Championship break'], [527, 630, 2030, 'the World Cup break'], [531, 702, 2032, 'the European Championship break'], [602, 704, 2036, 'the European Championship break']] }, // end E (2026: 4 Apr to 29 Nov with a World Cup break)
  'Süper Lig': { start: '2026-08-15', end: '2027-05-23' }, // end E
  'Russian Premier League': { start: '2026-07-25', end: '2027-05-29', breaks: [[1207, 226]] },
  'Austrian Bundesliga': { start: '2026-08-01', end: '2027-05-17', breaks: [[1213, 205]] },
  'Swiss Super League': { start: '2026-07-25', end: '2027-05-30', breaks: [[1220, 116]] },
  // the Euros and the 2030 World Cup: about six weeks off from the release, back around the semi-finals (research 14
  // section 3.2; 2026's 29 May to 11 July, P)
  Eliteserien: { start: '2027-03-13', end: '2027-11-28', breaks: [[529, 709, 2028, 'the European Championship break'], [527, 707, 2030, 'the World Cup break'], [531, 711, 2032, 'the European Championship break'], [602, 713, 2036, 'the European Championship break']] }, // end E (2026: 14 Mar to 13 Dec with a World Cup break)
  'Czech First League': { start: '2026-07-25', end: '2027-05-23', breaks: [[1220, 129]] }, // end E
  // the host's league stops for the Asian Cup of December 2027 (P, research 14 section 3.2; the days E, from the
  // release to ten days after the final) and for the World Cup of January 2035
  'Saudi Pro League': { start: '2026-08-15', end: '2027-05-29', breaks: [[1213, 1231, 2027, 'the Asian Cup break'], [101, 201, 2028, 'the Asian Cup break'], [101, 301, 2035, 'the World Cup break']] },
  'Super League Greece': { start: '2026-08-22', end: '2027-05-16', breaks: [[1221, 103]] }, // end E (the regular season ends 21 Mar, P)
  'Scottish Premiership': { start: '2026-08-01', end: '2027-05-16' }, // end E
};
// a World Cup in January and February 2035 stops the European leagues that play August to May, and the Russian one,
// about 1 January to 25 February, as Qatar 2022 stopped them in November and December (E, research 14 section 3.2); a
// league's second tier takes its top flight's breaks (tierMeta)
for (const [lg, m] of Object.entries(LEAGUES)) if (Number(m.start.split('-')[1]) >= 7 && !['Liga MX', 'MLS', 'J1 League', 'Saudi Pro League'].includes(lg)) m.breaks = [...(m.breaks ?? []), [101, 225, 2035, 'the World Cup break']];
/** International windows and the calendar's Saturdays: season.js (FIFA's dates, P). Winter breaks above are E,
 * except the Bundesliga, Russian, Swiss and Greek ones (research 2.5). */
/** Why the coach's club has 10 days or more without a league match (null for a normal gap); a two-week gap with no
 * word looked like a missing match in the 5 Dec QA. */
export function breakOf(c, from, to) {
  if (to - from < 10) return null;
  const hit = (on) => { for (let d = from + 1; d < to; d++) if (on(d)) return true; return false; };
  // a named stop (a tournament's) before the plain winter break it swallows (the Bundesliga's 2034/35)
  const brs = (LEAGUES[c.league]?.breaks ?? []).filter((b) => hit((d) => SE.inRanges(d, [b]))), br = brs.find((b) => b[3]) ?? brs[0];
  return br ? br[3] ?? 'winter break' : hit((d) => SE.inWindow(d)) ? 'international break' : 'a round off';
}
/** Club strength for the other matches: the usual eleven's mean level against the league's, in units of the spread of
 * its players' levels (so a league's expected goals stay near the engine's 2.8 a match). */
/** From the second season on (now), club strength comes from each eleven's level now: the other clubs' from the men
 * they hold (c.others), the coach's from his own team sheet; a club the game does not follow (a second-tier club, a
 * club of another country) keeps its pack eleven (E). The league is the top flight as it stands (c.divs, v1.1 row 9);
 * other clubs (names) are read on its scale, and every club but the coach's carries its lift (tiers.js LIFT). */
function strengths(D, league, c = null, now = false, names = []) {
  const t1 = c ? divsOf(D, c, league).t1 : D.clubs.filter((x) => x.league === league).map((x) => x.name);
  const lvOf = (name) => (now && (name === c.club || c.others?.[name]) ? xiIds(D, name === c.club ? c.team : clubTeam(D, c, name)).map((id) => levelOf(D, c, id)) : (D.club.get(name)?.xi ?? []).map((id) => D.byId.get(id)?.level ?? 0));
  const lv = t1.map(lvOf), all = lv.flat(), mu = mean(all), sd = Math.sqrt(mean(all.map((x) => (x - mu) ** 2))) || 1;
  const str = Object.fromEntries(t1.map((x, i) => [x, (mean(lv[i]) - mu) / sd]));
  for (const n of names) if (str[n] == null && D.club.has(n)) str[n] = (mean(lvOf(n)) - mu) / sd;
  const lift = c?.divs?.[league]?.lift ?? {};
  for (const [n, x] of Object.entries(lift)) if (str[n] != null && n !== c.club) str[n] += x;
  return { str, lv: [mu, sd] };
}
const strengthsNow = (D, c, names) => strengths(D, c.league, c, true, names);
// ---------- Europe (v1.1 row 7: research/10-european-cups.md; formats in europe.js, the season in season.js) ----------
/** The other clubs' European matches from club strength in units of 0.045 of level and a home edge of 0.15 (E: on
 * 2026/27's real draws, with levels from Club Elo by the pack's line, they put 8th on 15.4 points and 24th on 9.0 over
 * 8 matches, research 14-16 and 9-11; 12.1 and 6.6 over 6, research 11-12 and 7; home 48%, draws 20%, away 31%,
 * research 51, 19 and 30). */
export const EU = { sd: 0.045, edge: 0.15 };
const EU_KEYS = ['ucl', 'uel', 'uecl'];
/** A league whose season runs July or August to May, as the European season does; a calendar-year league (Sweden,
 * Norway) plays one European season across two of its own, which the game does not hold yet. */
const augMay = (league) => { const s = LEAGUES[league]?.start; return Boolean(s) && Number(s.slice(5, 7)) >= 6; };
const coefs = (D) => Object.fromEntries(EU_KEYS.flatMap((k) => D.europe.comps[k].clubs.map((x) => [x.name, x.coef])));
/** His association's clubs in each competition's league phase next season: the access list's places (P: the default
 * list by the 2027/28 ranking) filled from the final table and the cup winner (P: a cup winner already in Europe passes
 * its place to the best club not yet in). Qualifying is not played yet (E): each competition takes as many of his
 * association's clubs as its 2026/27 league phase held (the rate qualifying let through), at least its direct places,
 * in the list's order; a club the Champions League could not take goes on to the Europa League, and from there to the
 * Conference League, as the losers of qualifying do (P). A title holder comes on top (P: the Champions League's and the
 * Europa League's go to the Champions League, the Conference League's to the Europa League). */
function entrantsOf(D, assoc, order, cupWinner = null, holder = null) {
  const X = D.europe, list = X.access?.['2027']?.[assoc] ?? [];
  const top = Math.max(0, ...list.filter(([p]) => p !== 'CW').map(([p]) => p)), cwIn = cupWinner != null && cupWinner !== holder?.club && !order.slice(0, top).includes(cupWinner);
  const queue = order.filter((n) => n !== holder?.club && !(cwIn && n === cupWinner));
  const slots = list.map(([p, comp, round]) => ({ comp, direct: round === 'league', club: p === 'CW' && cwIn ? cupWinner : queue.shift() })).filter((x) => x.club);
  const out = { ucl: [], uel: [], uecl: [] };
  if (holder) out[holder.comp].push(holder.club);
  let carry = [];
  for (const k of EU_KEYS) {
    const mine = slots.filter((x) => x.comp === k), direct = mine.filter((x) => x.direct).map((x) => x.club), q = [...carry, ...mine.filter((x) => !x.direct).map((x) => x.club)];
    const take = [...direct, ...q].slice(0, Math.max(direct.length, X.comps[k].clubs.filter((x) => x.assoc === assoc).length));
    out[k].push(...take.filter((x) => !out[k].includes(x)));
    carry = q.filter((x) => !take.includes(x));
  }
  return out;
}
/** A later season's field: 2026/27's from the other associations (their leagues are not played) with his association's
 * clubs in its place, in pots by club coefficient (2026/27's, E: the game does not move coefficients yet; a holder in
 * pot 1, P); his association's extra clubs push out the lowest-ranked of the others, so the field stays 36 (E). */
function fieldOf(D, key, assoc, mine, holder = null) {
  const coef = coefs(D), rank = (n) => (n === holder ? Infinity : coef[n] ?? 0), by = (a, b) => rank(b) - rank(a) || a.localeCompare(b);
  const pool = (k) => D.europe.comps[k].clubs.filter((x) => x.assoc !== assoc).map((x) => x.name);
  // his association sending fewer clubs than in 2026/27 leaves places: the competition below's best clubs take them (as
  // qualifying would; the Conference League takes the Europa League's lowest), so the field is always 36 (E)
  const own = pool(key).sort(by), next = { ucl: 'uel', uel: 'uecl', uecl: 'uel' }[key];
  const more = pool(next).filter((n) => !own.includes(n) && !mine.includes(n)).sort(by);
  if (key === 'uecl') more.reverse();
  return [...own, ...more].slice(0, 36 - mine.length).concat(mine).sort(by);
}
/** June's first call-up day of calendar year y: its window's first day, or a summer tournament's release day when
 * that is earlier (the 2030 World Cup's, 27 May, a week before the window). season.js keeps the cups' and Europe's
 * last rounds before it (movedRounds). */
export function juneOf(y) {
  const a = SE.dayOf(y, 5, 10), b = SE.dayOf(y, 7, 15), ws = I.windowsNear(SE.dayOf(y, 1, 15)).filter((w) => w.call >= a && w.call <= b);
  return ws.length ? Math.min(...ws.map((w) => w.call)) : null;
}
SE.setJune(juneOf);
/** The European cup the coach's club plays this season, for season.js, or null. 2026/27 (yi 0) is the real one: its
 * field, draw and days. Later seasons: the field above, a draw by UEFA's rules (europe.js), 2026/27's days a year on,
 * kept on their weekdays (E: UEFA publishes them a season at a time). st: the season's club strength. */
function euFor(D, c, yi, st) {
  const X = D.europe, assoc = X?.assoc?.[c.league];
  if (!X || !assoc || !augMay(c.league)) return null;
  let key, clubs, draw = null, holder = null;
  if (yi === 0) {
    key = EU_KEYS.find((k) => X.comps[k]?.clubs.some((x) => x.name === c.club));
    if (!key) return null;
    clubs = [...X.comps[key].clubs].sort((a, b) => a.pot - b.pot).map((x) => x.name);
    draw = X.comps[key].fixtures.map((f) => [f.h, f.a, f.md - 1, SE.moved(f.date, 0)]);
  } else {
    // the last table's clubs (endSeason), or for a club new to the league its clubs by strength (E)
    const nx = c.euNext?.yi === yi && c.euNext.league === c.league ? c.euNext
      : entrantsOf(D, assoc, topOf(D, c, c.league).filter((n) => st.str[n] != null).sort((a, b) => st.str[b] - st.str[a]));
    key = EU_KEYS.find((k) => nx[k].includes(c.club));
    if (!key) return null;
    holder = nx.holder === c.club && key === 'ucl' ? c.club : null;
    clubs = fieldOf(D, key, assoc, nx[key], holder);
  }
  const C = X.comps[key], at = (s) => SE.moved(s, yi), two = key === 'ucl' ? (d) => [d - 1, d] : (d) => [d];
  // the last matchday on one night (P: 2026/27's fixtures, all on 27 Jan in the Champions League, 28 Jan in the Europa
  // League, 17 Dec in the Conference League)
  const mds = Object.keys(C.md).sort((a, b) => a - b), lp = mds.map((m) => (draw ? [...new Set(draw.filter((f) => f[2] === m - 1).map((f) => f[3]))].sort((a, b) => a - b) : m === mds.at(-1) ? [at(C.md[m])] : two(at(C.md[m]))));
  const R = SE.movedRounds([...['po', 'r16', 'qf', 'sf'].map((k) => C.ko[k]), [C.ko.final]], yi);
  const ko = Object.fromEntries(['po', 'r16', 'qf', 'sf'].map((k, i) => [k, R[i].map(two)]));
  ko.final = [[R[4][0]]];
  // strength on one European scale: the coach's league's clubs from their elevens now, the others from the pack's
  const [mu, sd] = st.lv, tops = new Set(topOf(D, c, c.league)), str = {}, coef = coefs(D), as = Object.fromEntries(EU_KEYS.flatMap((k) => X.comps[k].clubs.map((x) => [x.name, x.assoc])));
  for (const n of clubs) str[n] = ((st.str[n] != null && tops.has(n) ? mu + st.str[n] * sd : mean((D.club.get(n)?.xi ?? []).map((id) => who(D, id)?.level ?? 0))) - mu) / EU.sd;
  return { key, name: C.name, venue: C.ko.venue ?? null, clubs, assoc: Object.fromEntries(clubs.map((n) => [n, as[n] ?? assoc])), coef: Object.fromEntries(clubs.map((n) => [n, coef[n] ?? 0])),
    pots: key === 'uecl' ? 6 : 4, per: key === 'uecl' ? 1 : 2, lp, ko, draw, str };
}
/** The board's European aim from the club's strength rank in the field (E, as cup.js cupAim): the strongest three the
 * semi-finals, then the quarter-finals, the round of 16, the knockout phase (the league phase's top 24); no target for
 * the weakest eight. at: euRun's scale (0: the top 24). */
function euAimOf(D, c) {
  const U = c.season.eu;
  if (!U || !U.clubs.includes(c.club)) return null;
  const n = U.clubs.length, rank = 1 + U.clubs.filter((x) => (U.str[x] ?? 0) > (U.str[c.club] ?? 0)).length, why = `Your club is ${strongest(rank, n)} in the ${U.name}.`;
  const [at, say] = rank <= 3 ? [3, 'Reach the semi-finals.'] : rank <= 8 ? [2, 'Reach the quarter-finals.'] : rank <= 16 ? [1, 'Reach the round of 16.'] : rank <= 28 ? [0, 'Reach the knockout phase: the top 24 of the league phase.'] : [null, 'Enjoy the nights: no target.'];
  return { at, say, why };
}
/** For the page: the league phase's table so far (null with no European cup), and the knockout rounds' names. */
export const euTableOf = (c) => (c.season?.eu ? SE.euTable(c.season) : null);
export const EU_ROUNDS = SE.EU_ROUNDS;
/** A run against the board's aim: met or missed, then the aim in the board's words (the old words, "went out in the
 * semi-finals, where the board wanted you to reach the quarter-finals", read as a miss). */
const aimText = (aim, met) => `, aim ${met ? 'met' : 'missed'} (the board wanted you to ${aim.say.charAt(0).toLowerCase()}${aim.say.slice(1, -1)})`;
/** How a European run reads against the aim. */
function euWords(c, S = c.season, aim = c.board.eu) {
  const U = S.eu, run = U && SE.euRun(S, c.club);
  if (!run) return null;
  const out = run.at === 5 ? `won the ${U.name}` : run.at === 4 ? 'lost the final' : run.at >= 1 ? `went out in the ${SE.EU_ROUNDS[run.at]}` : run.po ? 'went out in the knockout play-offs' : `finished ${ordinal(run.rank)} of ${U.clubs.length} in the league phase`;
  const met = aim?.at == null ? null : aim.at === 0 ? run.rank <= 24 : run.at >= aim.at;
  return { run, met, words: `${cap(out)}${aim?.at != null ? aimText(aim, met) : ''}.${U.winner && run.at !== 5 ? ` Winners: ${U.winner}.` : ''}` };
}
/** The league phase after one of his matches: his place so far, or once it is over where it sends him. */
function euPhaseWords(c) {
  const S = c.season, U = S.eu, n = U.clubs.length;
  if (U.table) { const r = U.table.indexOf(c.club) + 1; return `League phase over: ${ordinal(r)} of ${n}, ${r <= 8 ? 'straight into the round of 16' : r <= 24 ? 'into the knockout play-offs' : `out of the ${U.name}`}.`; }
  const tb = SE.euTable(S), i = tb.findIndex((x) => x.club === c.club), me = tb[i];
  return `${ordinal(i + 1)} of ${n} in the league phase with ${me.pts} point${me.pts === 1 ? '' : 's'} from ${me.p} match${me.p === 1 ? '' : 'es'}.`;
}
/** News from Europe the coach has not had: where the league phase left him, and each knockout draw he is in. */
function euNews(D, c) {
  const S = c.season, U = S.eu;
  if (!U || !U.clubs.includes(c.club) || c.phase === 'sacked') return;
  U.told ??= 0;
  if (U.table && U.told === 0) {
    U.told = 1;
    // his own last league-phase match, just played, already said it (euPhaseWords): this is for a coach who came later
    const r = U.table.indexOf(c.club) + 1, last = Math.max(...U.lpFx.map((i) => S.fixtures[i]).filter((f) => f.h === c.club || f.a === c.club).map((f) => S.rounds[f.r].day));
    if (c.day - last > 1) event(c, `${U.name}: league phase over, ${ordinal(r)} of ${U.clubs.length}.`, r <= 8 ? 'Straight into the round of 16: the top eight skip the play-offs.' : r <= 24 ? 'Into the knockout play-offs, two legs against a club from the other half of the 9th to 24th.' : 'Only the top 24 go on: your European season is over.');
  }
  for (let k = Math.max(0, U.told - 1); k < U.ties.length; k++) {
    if (k + 1 < U.told) continue;
    const T = (U.ties[k] ?? []).map((i) => S.ties[i]).find((x) => x.hi === c.club || x.lo === c.club);
    if (!T) continue;
    U.told = k + 2;
    const opp = T.hi === c.club ? T.lo : T.hi, f1 = S.fixtures[T.fx[0]], when = dateText(S.rounds[f1.r].day);
    event(c, `${U.name} ${SE.EU_ROUND[k]}${k === 4 ? '' : ' draw'}: ${opp}.`, k === 4 ? `${when}${U.venue ? ` in ${U.venue}` : ''}, one match on neutral ground.` : `First leg ${f1.h === c.club ? 'at home' : 'away'} on ${when}; ${T.hi === c.club ? 'you have the second leg at home' : 'they have the second leg at home'}.`);
  }
}
// ---------- the club cups outside Europe (v1.1 row 12 step 2a: research/13-club-cups-outside-europe.md; formats in
// ccup.js, the clubs and the strength fit in the pack's cc, tools/players/cc_clubs.py) ----------
const CC_CONF = { 'Brasileirão': 'CONMEBOL', 'Liga Profesional': 'CONMEBOL', MLS: 'CONCACAF', 'Liga MX': 'CONCACAF', 'J1 League': 'AFC', 'Saudi Pro League': 'AFC' };
/** Each confederation's competitions in the order a club is placed: a club in the Libertadores (the ACL Elite) is not in
 * the Sudamericana (the ACL Two); the Leagues Cup comes first because its top three go to the next Champions Cup. */
const CC_KEYS = { CONMEBOL: ['lib', 'sud'], CONCACAF: ['lc', 'ccc'], AFC: ['acle', 'acl2'] };
const CC_ASSOC = { 'Brasileirão': 'BRA', 'Liga Profesional': 'ARG', MLS: 'USA', 'Liga MX': 'MEX', 'J1 League': 'JPN', 'Saudi Pro League': 'KSA' };
/** The real edition a season of the league plays, as years after the pack's: the Libertadores and Sudamericana of the
 * calendar year (yi 0 is 2027), the Champions Cup of the spring the season ends in (MLS's sprint season and Liga MX's
 * 2026/27 play the 2027 one), the ACL of the season; the Leagues Cup of August, so the first season has none (Liga MX's
 * 2026 edition was before the career, and MLS's sprint season ends before the 2027 one). */
const ccYear = (key, yi) => (key === 'lc' ? (yi >= 1 ? yi - 1 : null) : yi);
/** A competition's stages with each leg's nights moved k years on (season.js movedRounds): the ACL's West and East
 * nights; the Libertadores', Sudamericana's and Champions Cup's Tuesday, Wednesday and Thursday around the published
 * date (E: the dates are the week's middle night, the matches spread over the three); the Champions Cup's round one over
 * its four weeks (P); a stage on real fixtures (the ACL's league stage and groups) on its fixtures' days. */
function ccStages(key, C, k) {
  const out = C.stages.map((s) => ({ key: s.key, name: s.name, legs: s.legs, days: [] })), rows = [], at = [], onFx = (s) => C.fixtures && (s.key === 'league' || s.key === 'groups');
  C.stages.forEach((s, si) => {
    if (onFx(s)) return;
    const legs = s.key === 'r1' && s.weeks ? [s.weeks.slice(0, 2), s.weeks.slice(2, 4)] : s.dates.map((d, l) => [d, ...(s.east?.[l] ? [s.east[l]] : [])]);
    legs.forEach((r, l) => { rows.push(r); at.push([si, l]); });
  });
  SE.movedRounds(rows, k).forEach((ds, i) => { out[at[i][0]].days[at[i][1]] = [...ds]; });
  for (const [si, s] of C.stages.entries()) {
    if (onFx(s)) {
      const md = Math.max(...C.fixtures.map((f) => f.md));
      out[si].days = Array.from({ length: md }, (_, m) => [...new Set(C.fixtures.filter((f) => f.md === m + 1).map((f) => SE.moved(f.date, k)))].sort((a, b) => a - b));
    } else if (['lib', 'sud', 'ccc'].includes(key) && s.key !== 'final' && s.key !== 'r1') out[si].days = out[si].days.map((ds) => (ds.length === 1 ? [ds[0] - 1, ds[0], ds[0] + 1] : ds));
  }
  return out;
}
/** A club's strength on the cups' scale, as season.js and ccup.js read it: its level L (his league's clubs from their
 * elevens now, other pack clubs from the pack's eleven, an estimated side from its target), its league's offset as a
 * level (fit.b x (off - the confederation's reference), ccdata.js), in units of EU.sd from his league's mean level;
 * k: the factor the offset puts on its men's abilities in the engine (L with the offset over L, his decision of 6 Dec:
 * one strength per club, the offset only between associations). */
function ccSide(D, c, st, conf, n, tops) {
  const f = D.cc.fit, x = D.club.get(n), [mu, sd] = st.lv;
  if (!x) return { str: 0, k: 1 };
  const L = x.cc && x.est ? x.target : st.str[n] != null && tops.includes(n) ? mu + st.str[n] * sd : mean(x.xi.map((id) => who(D, id)?.level ?? 0));
  const add = x.league ? f.b * ((f.off[x.league] ?? 0) - f.offRef[conf]) : 0;
  return { str: (L + add - mu) / EU.sd, k: L > 0 ? (L + add) / L : 1 };
}
/** The coach's continental cups this season, for season.js plan, or null when his club plays none. The first season's
 * are the real ones (the pack's fields, draws and fixtures); a later season keeps the other associations' clubs (E:
 * their leagues are not played) and fills his association's places in their seed order from his league: its clubs that
 * won a cup that qualifies (P: the Libertadores' and the Sudamericana's winners go to the next Libertadores, the ACL
 * Two's to the next ACL Elite), then the last table's order (c.ccNext; by strength for a coach new to the league), a
 * club in the higher competition not in the lower one. The Champions Cup's places wait on the Leagues Cup (ccup.js). */
function ccFor(D, c, yi, st) {
  const X = D.cc, lg = c.league, conf = CC_CONF[lg];
  if (!X || !conf || c.div === 2) return null;
  const tops = topOf(D, c, lg), nx = c.ccNext?.yi === yi && c.ccNext.league === lg ? c.ccNext : null;
  const order = (nx?.order ?? [...tops].filter((n) => st.str[n] != null).sort((a, b) => st.str[b] - st.str[a] || a.localeCompare(b))).filter((n) => tops.includes(n));
  const placed = new Set(), comps = [], assoc0 = {};
  for (const C of Object.values(X.comps)) for (const x of C.clubs) assoc0[x.name] ??= x.assoc;
  const ours = (n) => D.club.get(n)?.league === lg;
  for (const key of CC_KEYS[conf]) {
    const C = X.comps[key], k = ccYear(key, yi);
    if (!C || k == null) continue;
    let clubs = C.clubs.map((x) => x.name), late = null, map = {};
    const entry = Object.fromEntries(C.clubs.map((x) => [x.name, x.entry]));
    const region = key === 'acle' ? Object.fromEntries(C.clubs.map((x) => [x.name, x.seed])) : key === 'acl2' ? Object.fromEntries(Object.entries(C.groups).flatMap(([g, xs]) => xs.map((x) => [x, 'ABCD'.includes(g) ? 'W' : 'E']))) : null;
    if (k > 0) {
      let slots = clubs.filter(ours);
      if (key === 'ccc') slots = [...slots.filter((n) => entry[n] === 'r16'), ...slots.filter((n) => entry[n] !== 'r16')];
      const win = key === 'lib' ? nx?.won?.filter((w) => ['lib', 'sud'].includes(w[0])) : key === 'acle' ? nx?.won?.filter((w) => w[0] === 'acl2') : [];
      const q = [...new Set([...(win ?? []).map((w) => w[1]), ...order])].filter((n) => tops.includes(n) && !placed.has(n));
      slots.forEach((o, i) => { if (q[i]) map[o] = q[i]; });
      if (key === 'ccc' && comps.some((U) => U.key === 'lc')) late = { slots: slots.map((o) => map[o] ?? o), queue: q };
    }
    const rn = (n) => map[n] ?? n;
    clubs = clubs.map(rn);
    if (CC_KEYS[conf][1] !== 'ccc') for (const n of clubs) if (ours(n)) placed.add(n);
    const all = [...new Set([...clubs, ...tops])], sides = Object.fromEntries(all.map((n) => [n, ccSide(D, c, st, conf, n, tops)]));
    const re = (o) => Object.fromEntries(Object.entries(o).map(([n, v]) => [rn(n), v]));
    const asOf = (n) => assoc0[n] ?? CC_ASSOC[D.club.get(n)?.league] ?? null;
    comps.push({
      key, name: C.name, conf, venue: C.rules?.final?.venue ?? null, edge: X.fit.home[key] ?? 0.15, away: Boolean(C.rules?.away),
      clubs, entry: { ...re(entry), ...Object.fromEntries(tops.filter((n) => !clubs.includes(n)).map((n) => [n, null])) },
      assoc: Object.fromEntries(all.map((n) => [n, asOf(n)])), region: region && { ...re(region), ...Object.fromEntries(tops.map((n) => [n, CC_ASSOC[lg] === 'KSA' ? 'W' : 'E'])) },
      lg: Object.fromEntries(all.map((n) => [n, asOf(n) === 'MEX' ? 'Liga MX' : D.club.get(n)?.league ?? null])),
      str: Object.fromEntries(all.map((n) => [n, sides[n].str])), k: Object.fromEntries(all.map((n) => [n, sides[n].k])),
      fx: C.fixtures ? C.fixtures.map((f) => [rn(f.h), rn(f.a), f.md - 1, SE.moved(f.date, k)]) : null,
      groups: C.groups ? Object.fromEntries(Object.entries(C.groups).map(([g, xs]) => [g, xs.map(rn)])) : null,
      late, stages: ccStages(key, C, k), mine: clubs.includes(c.club),
    });
    for (const n of clubs) if (region?.[n] == null && comps.at(-1).region) comps.at(-1).region[n] ??= CC_ASSOC[lg] === 'KSA' ? 'W' : 'E';
  }
  const me = comps.filter((U) => U.mine || (U.key === 'ccc' && U.late && comps.some((V) => V.key === 'lc' && V.mine)));
  if (!me.length) return null;
  // CONMEBOL: the Libertadores' third-stage losers and group 3rds go on in the Sudamericana, so the two are one season;
  // the ACL's competitions are apart (a club in neither is not followed)
  const keep = conf === 'AFC' ? me : comps;
  // the nights his league keeps its midweek rounds off: his club's competitions' (in the ACL his region's), and the
  // Sudamericana's from where a Libertadores club can drop into it
  const days = [], reg = CC_ASSOC[lg] === 'KSA' ? 0 : 1;
  for (const U of keep) {
    const lib = keep.find((V) => V.key === 'lib'), drop = U.key === 'sud' && lib?.mine ? (lib.entry[c.club] === 'groups' ? 'po' : 'groups') : null;
    if (!U.mine && !drop && !(U.key === 'ccc' && U.late)) continue;
    const from = drop ? U.stages.findIndex((s) => s.key === drop) : 0;
    for (const s of U.stages.slice(from)) for (const ds of s.days) {
      if (U.fx && (s.key === 'league' || s.key === 'groups')) continue;
      days.push(...(U.region && ds.length === 2 ? [ds[reg]] : ds));
    }
    if (U.fx && U.mine) for (const [h, a, , d] of U.fx) if (h === c.club || a === c.club) days.push(d);
  }
  return { comps: keep, days };
}
/** The coach's competitions on the page and in the news: those his club is in (a club the Libertadores sends on to the
 * Sudamericana is in both). */
const ccMine = (c, S = c.season) => (S?.cc ?? []).filter((U) => U.clubs.includes(c.club));
/** The board's aim in each continental cup (E, as euAimOf): by the club's strength rank in the field of N, the
 * strongest 3 in 36 the semi-finals, 8 in 36 the quarter-finals, 16 in 36 the first knockout round, a club entering in a
 * qualifying stage the group stage; none for the rest. at: the stage's place in ccup.js LADDER. */
function ccAimsOf(D, c) {
  const out = {};
  for (const U of ccMine(c)) {
    const n = U.clubs.length, rank = 1 + U.clubs.filter((x) => (U.str[x] ?? 0) > (U.str[c.club] ?? 0)).length, lad = CC.LADDER[U.key];
    const ko = lad.find((k) => k !== 'groups'), pre = ['fs', 'ss', 'ts'].includes(U.entry[c.club]);
    const key = rank <= (3 * n) / 36 ? 'sf' : rank <= (8 * n) / 36 ? 'qf' : rank <= (16 * n) / 36 ? ko : pre && lad.includes('groups') ? 'groups' : null;
    const why = `Your club is ${strongest(rank, n)} in the ${U.name}.`;
    out[U.key] = key ? { at: lad.indexOf(key), say: `Reach the ${CC_STAGE[key]}.`, why } : { at: null, say: 'Enjoy the nights: no target.', why };
  }
  return out;
}
const theStage = (k) => (k === 'p1' || k === 'r1' ? CC_STAGE[k] : `the ${CC_STAGE[k]}`);
const CC_STAGE = { groups: 'group stage', r16: 'round of 16', qf: 'quarter-finals', sf: 'semi-finals', final: 'final', po: 'knockout round play-offs', r1: 'round one', p1: 'phase one', league: 'league stage', fs: 'first stage', ss: 'second stage', ts: 'third stage', third: 'third-place match' };
/** How a continental run reads, against the board's aim where it set one. */
function ccWords(c, U, S = c.season, aim = c.board.cc?.[U.key]) {
  const r = CC.run(S, U, c.club);
  if (!r) return null;
  const st = U.stages[r.si], table = st && CC.isTable(st);
  const out = r.won ? `won the ${U.name}` : !st ? `waits for ${U.entry[c.club] ? theStage(U.entry[c.club]) : 'the draw'}` : st.key === 'final' && U.done ? 'lost the final'
    : r.out ? (table ? `went out in ${theStage(st.key)}${r.gp ? `, ${ordinal(r.gp)}` : ''}` : `went out in ${theStage(st.key)}`) : `in ${theStage(st.key)}`;
  const third = U.done && U.third === c.club ? ', third place' : '';
  const reached = CC.ladderAt(U, r), met = aim?.at == null ? null : reached >= aim.at;
  const prize = CC.prize(S, U, c.club);
  return { run: r, met, words: `${U.name}: ${out}${third}${aim?.at != null && (r.out || r.won || U.done) ? aimText(aim, met) : ''}.${prize ? ` Prize money ${M.euros(prize)}.` : ''}${U.winner && !r.won ? ` Winners: ${U.winner}.` : ''}` };
}
/** Pays what his club has earned in the continental cups since the last time: into the open window's money, or kept for
 * the next window (c.prize). */
function ccPay(c) {
  const S = c.season;
  let add = 0;
  S.ccPaid ??= {};
  for (const U of ccMine(c)) { const x = CC.prize(S, U, c.club), d = x - (S.ccPaid[U.key] ?? 0); if (d > 0) { add += d; S.ccPaid[U.key] = x; } }
  if (!add) return 0;
  if (c.tw) c.tw.income += add;
  else c.prize = (c.prize ?? 0) + add;
  return add;
}
/** News from the continental cups the coach has not had: each draw he is in, his group's or table's end, a run's end
 * with the prize money. */
function ccNews(D, c) {
  const S = c.season;
  if (!S?.cc || c.phase === 'sacked') return;
  for (const U of ccMine(c)) {
    const told = (U.told ??= {});
    for (const [si, st] of U.stages.entries()) {
      if (!st.made || told[si]) continue;
      const T = st.ties.map((i) => S.ties[i]).find((x) => x.hi === c.club || x.lo === c.club), g = st.groups ? st.groups.findIndex((x) => x.includes(c.club)) : -1;
      if (!T && g < 0) continue;
      told[si] = 1;
      if (g >= 0) {
        const mine = st.fx.map((i) => S.fixtures[i]).filter((f) => f.h === c.club || f.a === c.club).sort((a, b) => S.rounds[a.r].day - S.rounds[b.r].day), f = mine[0];
        const who = st.key === 'groups' ? `group ${CC.LETTERS[g]} with ${st.groups[g].filter((x) => x !== c.club).join(', ')}` : `${mine.length} matches in the ${U.region?.[c.club] === 'W' ? 'West' : 'East'}`;
        event(c, `${U.name} ${CC_STAGE[st.key]}: ${who}.`, f ? `First match on ${dateText(S.rounds[f.r].day)}, ${f.h === c.club ? 'at home to' : 'away at'} ${f.h === c.club ? f.a : f.h}.` : '');
      } else if (T.p1) {
        const mine = st.ties.map((i) => S.ties[i]).filter((x) => x.hi === c.club || x.lo === c.club).map((x) => (x.hi === c.club ? x.lo : x.hi));
        event(c, `${U.name}: ${mine.join(', ')} in phase one.`, 'Three matches against the other league: 3 points a win, 2 a shootout win, 1 a shootout loss; the top four of each league go on.');
      } else {
        const opp = T.hi === c.club ? T.lo : T.hi, f1 = S.fixtures[T.fx[0]], when = dateText(S.rounds[f1.r].day);
        event(c, `${U.name} ${CC_STAGE[st.key]}${st.key === 'final' || st.key === 'third' ? '' : ' draw'}: ${opp}.`, T.fx.length === 1 ? `${when}, ${f1.n ? `on neutral ground${U.venue && st.key === 'final' ? ` (${U.venue})` : ''}` : f1.h === c.club ? 'at home' : 'away'}, one match.` : `First leg ${f1.h === c.club ? 'at home' : 'away'} on ${when}; ${T.hi === c.club ? 'you have the second leg at home' : 'they have the second leg at home'}.`);
      }
    }
    const r = CC.run(S, U, c.club);
    if (r && (r.out || r.won || (U.done && U.third === c.club)) && !told.end) {
      told.end = 1;
      const w = ccWords(c, U);
      event(c, w.words.split('.')[0] + '.', w.words.split('.').slice(1).join('.').trim());
    }
  }
  ccPay(c);
}
/** The continental season's opening words: each competition, his first match or the stage he enters in, the aim. */
function ccStart(c) {
  for (const U of ccMine(c)) {
    const aim = c.board.cc?.[U.key], st = U.stages.find((s) => s.key === U.entry[c.club]);
    event(c, `You are in the ${U.name}: from ${U.entry[c.club] ? theStage(U.entry[c.club]) : 'the first round'}${st ? `, which starts ${dateText(c.season.rounds[st.slots[0][0]].day)}` : ''}.`,
      `${U.clubs.length} clubs.${aim ? ` The board: ${aim.say.charAt(0).toLowerCase()}${aim.say.slice(1)} ${aim.why}` : ''}`);
  }
}
/** For the page: the coach's continental cups, each with its stages as tables (groups, the league stage, phase one) and
 * knockout rounds, his run in words. */
export function ccView(c) {
  const S = c.season;
  return ccMine(c).map((U) => ({
    key: U.key, name: U.name, winner: U.winner, words: ccWords(c, U)?.words ?? null,
    stages: U.stages.filter((s) => s.made).map((s) => ({
      key: s.key, name: s.name,
      tables: s.groups ? s.groups.map((g, gi) => ({ name: s.key === 'groups' ? `Group ${CC.LETTERS[gi]}` : gi ? 'East' : 'West', rows: CC.groupRows(S, U, s, gi) })) : s.key === 'p1' ? ['MLS', 'Liga MX'].map((n) => ({ name: n, rows: CC.lcRows(S, U, n).map((r) => ({ ...r, d: r.sw + r.sl })) })) : null,
      ties: s.groups || s.key === 'p1' ? [] : s.ties.map((i) => S.ties[i]).map((T) => ({ hi: T.hi, lo: T.lo, w: T.w, how: T.how ?? '', legs: T.fx.map((i) => S.fixtures[i]).map((f) => ({ h: f.h, a: f.a, s: f.s, pen: f.pen ?? null, et: f.et ?? null, day: S.rounds[f.r].day })) })),
    })),
  }));
}
/** A season's name from the league's own season index (yi: its dates; c.idx counts the career's seasons, for ages). */
const labelOf = (c, yi) => F.labelFor(c.league, yi, LEAGUES[c.league]?.start ?? '2026-08-15');
/** The cup's lower-division clubs this pack can field (data.js made their men; a club whose squad could not be read is
 * not in the pool). */
const cupPool = (D, league) => (D.cups?.[league]?.pool ?? []).map(([n]) => n).filter((n) => D.club.get(n)?.est);
/** The player's line about the cup. The pack's FA Cup line was written before the real 2026/27 draw ("last season's
 *  third-round sides; this season's draw is not made yet"): read in February after the game's fourth round, or in a
 *  later season, it was false (v1.1 QA, 20 Feb). The pool is a fixed year's, so name the year instead. */
const CUP_SAY = { 'Premier League': "The lower-division clubs in the draw are the real 2025/26 third round's; the game draws every round itself." };
export const cupSay = (D, league) => CUP_SAY[league] ?? D.cups?.[league]?.say ?? '';
const TABLE_KINDS = new Set(['rr', 'split', 'groups', 'div']);
/** A season of the league: its stages (formats.js), its cup with the clubs that enter each round (the strongest of the
 * top flight enter late where the cup says so, E: the real late entrants are the clubs in Europe or the Super Cup,
 * which the strongest stand for), and the second-tier clubs for its relegation play-offs (E: the strongest of the
 * cup's second-tier pool, standing in for the real second tier's play-off side). yi: the league's season index. */
function buildSeason(D, c, idx, yi = idx) {
  const lg = c.league, T = T2.TIERS[lg], d = divsOf(D, c, lg), two = c.div === 2 && Boolean(T) && !T.closed, R = D.tiers?.[lg];
  const meta = two ? tierMeta(D, lg) : LEAGUES[lg] ?? {};
  const rnd = mulberry(c.seed + idx * 7919 + (c.jobs?.length > 1 ? c.jobs.length * 104729 : 0)), clubs = [...(two ? d.t2 : d.t1)].sort();
  for (let i = clubs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [clubs[i], clubs[j]] = [clubs[j], clubs[i]]; }
  // the cup's clubs below the top flight: its pool as the pack has it, less the clubs now up, and the pack's top-flight
  // clubs now down (v1.1 row 9)
  const t1 = new Set(d.t1), t2 = new Set(d.t2), pool0 = cupPool(D, lg), pool = [...pool0.filter((n) => !t1.has(n)), ...d.t2.filter((n) => D.club.get(n)?.league === lg && !pool0.includes(n))];
  const st = idx > 0 && c.others ? strengthsNow(D, c, [...pool, ...d.t2]) : strengths(D, lg, c, false, [...pool, ...d.t2]), tier = {};
  for (const n of pool) tier[n] = t2.has(n) ? 2 : Math.max(2, D.club.get(n)?.tier ?? 3);
  for (const n of d.t2) tier[n] = 2;
  const def = D.cups?.[lg] ?? null, enter = [];
  if (def) {
    const tops = def.top?.length ? [...def.top.filter((n) => t1.has(n)), ...d.t1.filter((n) => !def.top.includes(n) && D.club.get(n)?.league !== lg)] : d.t1;
    const top = tops.filter((n) => st.str[n] != null).sort((a, b) => st.str[b] - st.str[a] || a.localeCompare(b));
    let used = 0;
    for (const [n, k] of def.late ?? []) { (enter[k] ??= []).push(...top.slice(used, used + n)); used += n; }
    enter[0] = [...(enter[0] ?? []), ...top.slice(used), ...pool];
    for (let k = 0; k < enter.length; k++) enter[k] ??= [];
  }
  // the other division's season, played from strength as this one is planned (its dice are kept, so the page can show
  // its table as it stands): the second tier's, whose clubs play the top flight's relegation play-offs; or, for a coach
  // in the second tier, the top flight's, whose clubs at the play-off places meet the tier's
  const seed = T2.seedOf(c.seed, lg, idx, c.jobs?.length ?? 1), reserve = R?.reserve ?? [];
  let po = [], up = null, other = null;
  if (T && !T.closed && !two && R) {
    const r = T2.tierSim(T, d.t2, reserve, st.str, seed), elig = T2.eligible(r.t2, new Set(reserve));
    po = (T.po ?? []).map(([, ref]) => (ref === 'L' ? r.lad?.w[0] : elig[ref - 1])).filter(Boolean);
    other = { div: 2, name: T.name, clubs: d.t2, legs: T.legs, seed: T2.seedOf(seed, 't2'), str: pick(st.str, d.t2), t2: r.t2, lad: r.lad };
  } else if (two) {
    const legs = T2.TOP_LEGS[lg] ?? 2, rows = T2.simTable(d.t1, st.str, legs, T2.seedOf(seed, 't1')).rows;
    up = { top: rows.map((x) => x.club), reserve, ppg: T.argentina ? Object.fromEntries(rows.map((x) => [x.club, r3(x.pts / (x.p || 1))])) : null };
    other = { div: 1, name: lgShortOf(D, lg), clubs: d.t1, legs, seed: T2.seedOf(seed, 't1'), str: pick(st.str, d.t1) };
  }
  // the Leagues Cup's month (P: 2027 ran 3 Aug to 5 Sep, both leagues paused) from the first season that plays it
  const lcb = !two && (lg === 'MLS' || lg === 'Liga MX') && ccYear('lc', yi) != null && D.cc?.comps?.lc ? { ...meta, breaks: [...(meta.breaks ?? []), [803, 905, 2026 + yi, 'the Leagues Cup']] } : meta;
  const S = SE.plan({ league: lg, yi, clubs, meta: lcb, cup: def, po, enter, eu: two ? null : euFor(D, c, yi, st), cc: two ? null : ccFor(D, c, yi, st), ...(two ? { stages: T2.tierStages(T), up } : {}) });
  const note = two ? T2.tierWords(T, clubs.length, lgShortOf(D, lg), reserve.length) : F.formatWords(lg, yi, clubs.length);
  return Object.assign(S, { idx, label: labelOf(c, yi), note: [two ? null : meta.note, note].filter(Boolean).join(' '), ...st, tier, div: two ? 2 : 1, other });
}

// ---------- second tiers: promotion and relegation (v1.1 row 9: research/12-second-tiers.md; rules in tiers.js) ----------
/** A country's divisions now (club names): the pack's top flight and second tier until a season's end moves them;
 * t3: the clubs gone down to the third tier (E: it has no table, its best come back up by strength); lift: tiers.js
 * LIFT; h: Argentina's points a match per club, its last three top-flight seasons (the two before the game's first
 * are E: from the club's strength). Every country's, so the clubs that call the coach are the top flights' as they
 * stand. */
function divsOf(D, c, lg) {
  c.divs ??= {};
  return (c.divs[lg] ??= { t1: D.clubs.filter((x) => x.league === lg).map((x) => x.name).sort(), t2: [...(D.tiers?.[lg]?.clubs ?? [])].sort(), t3: [], lift: {} });
}
/** A league's top flight as it stands. */
export const topOf = (D, c, lg) => c.divs?.[lg]?.t1 ?? D.clubs.filter((x) => x.league === lg).map((x) => x.name);
/** The coach's division: 2 for a second tier. */
export const divOf = (c) => (c.season?.div === 2 ? 2 : 1);
const lgShortOf = (D, lg) => D.lgname(lg).replace(/ \(.*\)$/, '');
/** The division's name the page shows: the league's, or its second tier's. */
export const divName = (D, c, two = divOf(c) === 2) => (two ? T2.TIERS[c.league]?.name : null) ?? lgShortOf(D, c.league);
const pick = (o, ks) => Object.fromEntries(ks.filter((k) => o[k] != null).map((k) => [k, o[k]]));
/** A second tier's dates: the tier's own where read (P), else the top flight's (E); its breaks are the top flight's. */
function tierMeta(D, lg) {
  const m = LEAGUES[lg] ?? {}, R = D.tiers?.[lg] ?? {}, T = T2.TIERS[lg];
  // a second tier stops for the January World Cup of 2035 four weeks from the release, not its top flight's eight (E:
  // in 2022 the second tiers ranged from none to the whole tournament; a 46-round Championship cannot lose eight weeks)
  const breaks = (m.breaks ?? []).map((b) => (b[2] === 2035 && b[0] === 101 && /World Cup/.test(b[3] ?? '') ? [101, 128, 2035, b[3]] : b));
  return { start: R.start ?? T.start ?? m.start, end: R.end ?? T.end ?? m.end, breaks, legs: T.legs };
}
/** The pack's club strength for a country's cheap seasons: its top flight's scale, the second tier and the cup's
 * lower clubs on it (calibrated so, tools calib.mjs). */
const baseOf = (D, lg) => cached(D, `tbase:${lg}`, () => strengths(D, lg, null, false, [...(D.tiers?.[lg]?.clubs ?? []), ...cupPool(D, lg)]).str);
const lifted = (D, c, lg) => { const b = { ...baseOf(D, lg) }, L = c.divs?.[lg]?.lift ?? {}; for (const [n, x] of Object.entries(L)) if (b[n] != null) b[n] += x; return b; };
/** The relegated coach's board (E): it keeps the coach more often when it only asked him to stay up (research 12
 * section 8: 75% of the big five's relegated clubs 2010-2026 changed coach in the season or after it; the board's
 * sackings in the season take their share). */
export const KEEP = { 'staying up': 0.6, 'keeping clear of the bottom': 0.6, 'a safe place in mid-table': 0.4 };
export const keepChance = (aim) => KEEP[aim?.short] ?? 0.2;
/** A second tier's money against its top flight's (research 12 section 8, ratio of mean revenue, E for France and the
 * default), and England's parachute payments as a share of a Premier League club's mean revenue (P: 48.6 and 39.8
 * million pounds in the first two seasons, against about 340 million, E). */
export const TIER_MONEY = { 'Premier League': 0.2, Bundesliga: 0.24, 'La Liga': 0.11, 'Serie A': 0.16, 'Ligue 1': 0.16 };
export const PARACHUTE = { 'Premier League': [0.14, 0.12] };
/** The share of its top-flight money a club has in the second tier, in the season t (career index). */
export const tierMoney = (c, t = c.idx) => (TIER_MONEY[c.league] ?? 0.16) + (PARACHUTE[c.league]?.[t - (c.downAt ?? t)] ?? 0);
/** The board's aim in a second tier (E, as aimFor): the clubs strongest in it are asked to go up. */
export function tierAim(T, rank, n) {
  const up = T.up.length, lad = Math.max(0, ...(T.ladder ?? []).flatMap((r) => r.ties.flat()).filter((x) => typeof x === 'number'), ...(T.po ?? []).map(([, r]) => (typeof r === 'number' ? r : 0)));
  const floor = n - (T.down2 || 3), L = up && rank <= up ? up : Math.min(rank + 2, floor), at = L === 1 ? '1st' : `${ordinal(L)} or higher`;
  const [short, say] = L <= up ? ['promotion', `win promotion: finish ${at}`] : L <= lad ? ['a play-off place', `reach the promotion play-offs: finish ${at}`]
    : L <= n / 2 ? ['the top half', `finish in the top half, ${at}`] : L < floor ? ['a safe place in mid-table', `finish safely in mid-table, ${at}`] : ['staying up', `stay up: ${at}`];
  return { L, rank, n, short, say: `${say}.` };
}
/** The coach's second tier's play-offs as played: the ladder (tiers.js ladder's shape) and the relegation play-offs. */
function upResult(S) {
  const si = S.stages.findIndex((x) => x.kind === 'up'), st = S.stages[si];
  if (!st?.made) return { lad: null, po: [] };
  const tie = (x) => ({ hi: x.hi, lo: x.lo, w: x.w, g: x.agg ?? null });
  const rs = st.ties.map((r) => r.map((i) => tie(S.ties[i]))), lad = rs.filter((_, k) => !st.rounds[k].po);
  return { lad: lad.length ? { ties: lad, w: lad.at(-1).map((x) => x.w) } : null, po: rs.find((_, k) => st.rounds[k].po) ?? [] };
}
/** The other division's table as it stands (or final): the same dice as the season it was played from, cut at the
 * share of the coach's league season played. */
export function otherTable(S) {
  const O = S.other;
  if (!O) return null;
  const lf = S.fixtures.filter((f) => f.tie == null && f.cup == null && !f.eu && !f.cc), done = lf.filter((f) => f.s).length, all = T2.simTable(O.clubs, O.str, O.legs, O.seed);
  const upto = lf.length && done < lf.length ? Math.floor((all.rounds * done) / lf.length) : Infinity;
  return { name: O.name, div: O.div, rows: upto === Infinity ? all.rows : T2.simTable(O.clubs, O.str, O.legs, O.seed, upto).rows, final: upto === Infinity };
}
/** The places that move in the coach's table, by its league's rules: club → 'up' (straight up), 'po' (a play-off for a
 * place up, or the top flight's relegation play-off) or 'dn' (straight down). In a second tier the reserve sides are
 * passed over; Argentina's last in the table and last on the three-season average (the seasons before the game's
 * first from strength, E) go down. */
export function placeMarks(D, c) {
  const S = c.season, lg = S.league ?? c.league, T = T2.TIERS[lg], m = new Map();
  if (!T || T.closed || !D.tiers?.[lg]) return m;
  const tb = table(c), names = tb.map((r) => r.club), n = names.length;
  if (S.div === 2) {
    const res = new Set(D.tiers[lg].reserve), el = names.filter((x) => !res.has(x));
    const po = [...(T.ladder ?? []).flatMap((r) => r.ties.flat()), ...(T.po ?? []).map(([, r]) => r)].filter((x) => typeof x === 'number');
    el.forEach((x, i) => { if (T.up.includes(i + 1)) m.set(x, 'up'); else if (po.includes(i + 1)) m.set(x, 'po'); });
    for (const x of names.slice(n - (T.down2 ?? 0))) m.set(x, 'dn');
    return m;
  }
  names.forEach((x, i) => { if (T.down.includes(i + 1)) m.set(x, 'dn'); else if ((T.po ?? []).some(([p]) => p === i + 1)) m.set(x, 'po'); });
  if (T.argentina && tb.some((r) => r.p)) {
    const h = c.divs?.[lg]?.h ?? {}, avg = (r) => { const xs = [...(h[r.club] ?? [1.37 + 0.5 * (S.str[r.club] ?? 0), 1.37 + 0.5 * (S.str[r.club] ?? 0)]), r.pts / (r.p || 1)].slice(-3); return xs.reduce((s, x) => s + x, 0) / xs.length; };
    m.set(names.at(-1), 'dn');
    const low = tb.filter((r) => r.club !== names.at(-1)).sort((a, b) => avg(a) - avg(b))[0];
    if (low) m.set(low.club, 'dn');
  }
  return m;
}
export const upRoundName = SE.upRound;
/** The season end's moves for the page: the words (tiers.js moveWords) and where the coach's club plays next. */
export function movesNow(D, c) {
  const mv = c.moves, S = c.season;
  if (!mv || mv.label !== S.label || mv.league !== c.league) return null;
  const T = T2.TIERS[mv.league], words = T2.moveWords(T, mv, lgShortOf(D, mv.league)), rec = c.seasons.at(-1);
  const next = c.phase === 'sacked' ? null : `Next season ${c.club} play in the ${c.div === 2 ? T.name : lgShortOf(D, c.league)}.`;
  return { words, next, move: rec?.move ?? null, title: S.div === 2 ? `Up and down: the ${T.name}` : `Up and down: the ${lgShortOf(D, mv.league)}` };
}
/** A season's end in every country (v1.1 row 9): the coach's from his season (its table, its play-offs, the other
 * division's season played from strength as his was planned), the others' from strength (tiers.js); who goes up and
 * down by each league's rules, the third tier's swaps, the lifts, Argentina's average. Returns the coach's country's
 * moves. */
export function worldEnd(D, c, tb) {
  const S = c.season, world = {};
  let mine = null;
  for (const lg of Object.keys(T2.TIERS)) {
    const T = T2.TIERS[lg], R = D.tiers?.[lg];
    if (T.closed || !R || !D.leagues.includes(lg)) continue;
    const d = divsOf(D, c, lg), seed = T2.seedOf(c.seed, lg, c.idx, c.jobs?.length ?? 1), me = lg === c.league && S.league === lg;
    const str = { ...lifted(D, c, lg), ...(me ? S.str : {}) };
    let t1, t2, lad = null, po = null, ppg = null;
    if (me && S.div === 2) {
      t2 = tb.map((r) => r.club); t1 = S.up?.top ?? T2.topSim(d.t1, str, T2.TOP_LEGS[lg] ?? 2, seed); ppg = S.up?.ppg ?? null;
      ({ lad, po } = upResult(S));
    } else if (me) {
      t1 = tb.map((r) => r.club);
      ({ t2, lad } = S.other?.t2 ? S.other : T2.tierSim(T, d.t2, R.reserve, str, seed));
      // the relegation play-offs as played (a save from before row 9 played them against the cup pool's stand-ins: the
      // tier's real club takes the stand-in's place, and its result)
      const ps = S.stages.findIndex((x) => x.kind === 'po'), real = T2.poOf(T, t1, t2, R.reserve, lad);
      if (ps >= 0 && S.stages[ps].made) po = S.stages[ps].ties[0].map((i, j) => { const x = S.ties[i], lo = real[j]?.[1] ?? x.lo; return { hi: x.hi, lo, w: x.w === x.hi ? x.hi : lo, g: x.agg ?? null }; });
      if (T.argentina) ppg = Object.fromEntries(tb.map((r) => [r.club, r.pts / (r.p || 1)]));
    } else {
      const rows = T2.simTable(d.t1, str, T2.TOP_LEGS[lg] ?? 2, T2.seedOf(seed, 't1')).rows;
      t1 = rows.map((r) => r.club);
      ({ t2, lad } = T2.tierSim(T, d.t2, R.reserve, str, seed));
      if (T.argentina) ppg = Object.fromEntries(rows.map((r) => [r.club, r.pts / (r.p || 1)]));
    }
    if (T.argentina) {
      d.h ??= Object.fromEntries(d.t1.map((n) => [n, [1.37 + 0.5 * (str[n] ?? 0), 1.37 + 0.5 * (str[n] ?? 0)].map(r3)]));
      for (const [n, x] of Object.entries(ppg ?? {})) d.h[n] = [...(d.h[n] ?? []), r3(x)].slice(-3);
    }
    const mv = T2.endOf(T, t1, t2, R.reserve, lad, po, str, seed, d.h ?? null);
    const cand = [...new Set([...cupPool(D, lg), ...d.t3])].filter((n) => !d.t1.includes(n) && !d.t2.includes(n));
    const nd = T2.applyMoves(T, d, mv, t2, cand, str, seed), lift = d.lift ?? {};
    for (const n of Object.keys(lift)) { lift[n] = r3(lift[n] * T2.LIFT.fade); if (Math.abs(lift[n]) < 0.02) delete lift[n]; }
    for (const n of mv.up) lift[n] = T2.LIFT.up;
    for (const n of mv.down) lift[n] = -T2.LIFT.down;
    if (d.h) { for (const n of mv.down) delete d.h[n]; for (const n of mv.up) d.h[n] = []; }
    Object.assign(d, { t1: nd.t1, t2: nd.t2, t3: nd.t3.slice(-40), lift });
    world[lg] = { up: mv.up, down: mv.down, rise: nd.rise, gone: nd.gone };
    if (me) mine = { league: lg, label: S.label, name: T.name, div: S.div, up: mv.up, down: mv.down, po: mv.po.map((x) => ({ hi: x.hi, lo: x.lo, w: x.w, g: x.g ?? null })), lad: lad?.w ?? [], rise: nd.rise, gone: nd.gone, t2: S.div === 2 ? null : t2 };
  }
  c.world = world;
  c.moves = mine;
  return mine;
}
/** What season.js needs to play the other matches: the career's dice, club strength (a neutral ground has no home
 * edge) with the men each club has that day (absShift), extra time from strength (cup.js), and shootouts from each
 * side's takers and keeper. */
export function ctxOf(D, c) {
  const S = c.season, at = { d: null }, str = (x) => (S.str[x] ?? 0) + absShift(D, c, x, at.d, S.lv[1]), eu = (x) => (S.eu?.str?.[x] ?? 0) + absShift(D, c, x, at.d, EU.sd);
  // a continental cup's match on its own scale and home edge (ccFor), the men each club has that day too
  const ccU = (f) => (f?.cc ? S.cc?.find((U) => U.key === f.cc) : null), cs = (U, x) => (U.str[x] ?? 0) + absShift(D, c, x, at.d, EU.sd);
  return absCtx(D, c, at, {
    rnd: () => rand(c), str: S.str, tier: (x) => S.tier?.[x] ?? 1,
    // the club cups (Europe's and the others') on the Elo scale with GOALS.europe, the league on its own (GOALS.league)
    score: (h, a, f) => { const U = ccU(f); return U ? scoreOf(c, cs(U, h), cs(U, a), f.n, U.edge) : f?.eu ? scoreOf(c, eu(h), eu(a), f.n, EU.edge) : scoreOf(c, str(h), str(a), f?.n, 0.1, K.GOALS.league); },
    extra: (h, a, f) => { const U = ccU(f); return U ? K.extraTime((l) => poisson(c, l), cs(U, h), cs(U, a)) : f?.eu ? K.extraTime((l) => poisson(c, l), eu(h), eu(a)) : K.extraTime((l) => poisson(c, l), str(h), str(a), K.GOALS.league); },
    pens: (h, a) => { const x = sideOf(D, c, h), y = sideOf(D, c, a); return K.shootout(() => rand(c), x.men, y.men, x.keeper, y.keeper).pen; },
  });
}
/** A club's eleven as shootout takers, with their abilities now. */
const sideOf = (D, c, name, ids = xiIds(D, name === c.club ? c.team : clubTeam(D, c, name))) => K.takersOf(D, ids, (p) => viewOf(D, c, p.id)?.a ?? p.a);
/** Plays the other matches up to now; when the coach's next match waits on them (a draw, the next stage), on to it. */
function advance(D, c) {
  const S = c.season, ctx = ctxOf(D, c), club = c.phase === 'sacked' ? null : c.club;
  SE.settle(S, club, ctx, c.now);
  if (club && !SE.nextOf(S, club) && !SE.over(S)) SE.settle(S, club, ctx);
  euNews(D, c);
  ccNews(D, c);
}

// ---------- the career ----------
/** The men at the club now, each as he is this season (level and abilities after his development): the pack's squad
 * when a career starts, then whoever the career holds (youngsters from the academy, men signed, not the men gone). */
export const squadOf = (D, c) => Object.keys(c.players).map((id) => viewOf(D, c, id)).filter(Boolean);
export const ageOf = (c, p) => (p.age == null ? null : p.age + c.idx);
export const xiIds = (D, t) => labels(D, t.formation).map((l) => t.slots[l]).filter(Boolean);
/** The age development runs on: his own at the career's start, or a guess when the pack does not know it or gives an
 * age no player has (guessAges; the card says "about"). */
const knownAge = (p) => p?.age != null && p.age <= 45;
const baseAge = (p) => (knownAge(p) ? p.age : p?.ga ?? 25);
const devAge = (c, p) => baseAge(p) + c.idx;
/** A guess at the age of the men the pack gives none (or an impossible one) for: 2,525 of its 13,354, nearly all
 * (2,516) men with no market value on record, whose level is an estimate too (lvEst; a third of the Argentine, Japanese
 * and Saudi leagues' men). Such a man is guessed from the 1,018 others with no value on record whose age is known: the
 * middle age of those of his league and kind (five at least), else of his kind in every league (P, the pack: their
 * middle age is 23, 19 in Serie A, 21 in the Bundesliga, 29 in the Saudi league; the men with minutes 26). Any other
 * man from the men of his league and kind within three level points (five at least), else of his kind in every league
 * (E). Until v1.1 they were all guessed by level, which made a boy on the books "about 26". */
export function guessAges(D) {
  return cached(D, 'ages', () => {
    const by = {}, all = {}, eby = {}, eall = {}, med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    for (const p of D.players) if (knownAge(p)) {
      const k = G.classOf(p);
      (by[`${p.league}:${k}`] ??= []).push(p);
      (all[k] ??= []).push(p.age);
      if (p.lvEst) { (eby[`${p.league}:${k}`] ??= []).push(p.age); (eall[k] ??= []).push(p.age); }
    }
    let n = 0;
    for (const p of D.players) if (!knownAge(p) && !p.made) {
      const k = G.classOf(p), e = eby[`${p.league}:${k}`] ?? [];
      if (p.lvEst) p.ga = e.length >= 5 ? med(e) : eall[k]?.length ? med(eall[k]) : 23;
      else {
        const near = (by[`${p.league}:${k}`] ?? []).filter((q) => Math.abs(q.level - p.level) <= 0.03).map((q) => q.age);
        p.ga = near.length >= 5 ? med(near) : all[k]?.length ? med(all[k]) : 25;
      }
      n++;
    }
    return n;
  });
}
/** His age this season (guessed where the pack has none: ageOf gives only known ones), and in words: "24", or "about
 * 24" for a guess. plus: seasons ahead (the summer's page speaks of next season). */
export const ageFor = (c, p, plus = 0) => devAge(c, p) + plus;
export const ageText = (c, p, plus = 0) => `${knownAge(p) ? '' : 'about '}${devAge(c, p) + plus}`;
/** Positions in words, from the place he plays most (the pack's positions), else his kind: the academy's boys read
 * "central midfielder" where the squad list said DM until stage 3b. */
export const POS_NAME = { GK: 'keeper', CB: 'center back', RB: 'right back', LB: 'left back', DM: 'defensive midfielder', CM: 'central midfielder', AM: 'attacking midfielder', RM: 'right midfielder', LM: 'left midfielder', RW: 'right winger', LW: 'left winger', CF: 'center forward', SS: 'second striker' };
export const posOf = (p) => { let best = null, bs = -1; for (const [k, v] of Object.entries(p?.pos ?? {})) if (v > bs && POS_NAME[k]) { bs = v; best = k; } return best; };
export const posName = (p) => POS_NAME[posOf(p)] ?? G.CLASS_NAME[G.classOf(p ?? {})];
const ONES = G.GROUPS.map(() => 1);
const r4 = (x) => Math.round(x * 10000) / 10000;
const profOf = (c, id) => G.profileOf(dice(c, `prof:${id}`));
const noiseOf = (c, id, s) => G.GROUPS.map((g, k) => luck(c, `dv:${id}:${s}:${k}`));
const MEMO = new Map();
/** A man the career does not follow (another club's): how far each group has moved since the pack by season t, with
 * the schedule as it is (no minutes) and his own profile and luck, fixed per save. A save from before stage 3a starts
 * counting at the season it was opened in (dev0). A man the coach sold to a club of the league carries what he became
 * with the coach (c.carry: his multipliers as of season t) and moves on from there. */
export function dvOf(D, c, id, t = c.idx) {
  const p = who(D, id);
  if (!p) return null;
  const cy = c.carry?.[id];
  if (cy && t === cy.t) return cy.dv;
  const from = Boolean(cy && t > cy.t), t0 = from ? cy.t : Math.max(c.dev0 ?? 0, p.j0 ?? 0);
  if (t <= t0) return null;
  const k = `${c.seed}:${from ? `c${cy.t}` : t0}:${id}:${t}`;
  let v = MEMO.get(k);
  if (v) return v;
  const prev = dvOf(D, c, id, t - 1) ?? ONES, st = G.yearStep(baseAge(p) + t - 1, profOf(c, id), null, noiseOf(c, id, t - 1));
  v = prev.map((x, j) => x * st[j]);
  if (MEMO.size > 300000) MEMO.clear();
  MEMO.set(k, v);
  return v;
}
/** His group multipliers this season (null while nothing has changed): the career's record for its own men, the lazy
 * one for everyone else. */
export const dvNow = (D, c, id) => { const dv = c.players[id]?.dv ?? c.loans?.[id]?.ps.dv ?? dvOf(D, c, id); return dv && dv.some((x) => x !== 1) ? dv : null; };
const ROSTER = new WeakMap();
/** The club a man plays for in this career: the coach's, the club he is on loan at, an other club's of the league
 * after its business, the club abroad a man who left the league went to ('' when none: released, out of contract),
 * or the pack's. */
export function clubOf(D, c, id) {
  if (c.players[id]) return c.club;
  if (c.loans?.[id]) return c.loans[id].club;
  if (!c.others) return c.abroad?.[id] != null ? c.abroad[id] || null : who(D, id)?.club ?? null;
  let m = ROSTER.get(c.others);
  if (!m || m.idx !== c.idx) {
    m = { idx: c.idx, by: new Map() };
    for (const [name, o] of Object.entries(c.others)) for (const [x] of o.sq) m.by.set(Number(x), name);
    ROSTER.set(c.others, m);
  }
  const at = m.by.get(Number(id));
  if (at) return at;
  if (c.abroad?.[id] != null) return c.abroad[id] || null;
  return c.retired?.includes(Number(id)) ? null : who(D, id)?.club ?? null;
}
/** A man as he is now in this career: his level and abilities after development, and the club he is at. */
export function viewOf(D, c, id) {
  const p = who(D, id);
  if (!p) return null;
  const dv = dvNow(D, c, id), club = clubOf(D, c, id), moved = club !== p.club;
  if (!dv && !moved) return p;
  return { ...p, ...(dv && { level: G.levelNow(D, p, dv), a: G.attrsNow(D, p, dv) }), ...(moved && { club, league: club ? D.club.get(club)?.league ?? c.league : null }) };
}
export const levelOf = (D, c, id) => { const p = who(D, id); if (!p) return 0; const dv = dvNow(D, c, id); return dv ? G.levelNow(D, p, dv) : p.level; };
/** The mean level now of a team sheet's eleven. */
export const xiNow = (D, c, t) => xiLevel(D, t, (p) => levelOf(D, c, p.id));
/** What team.js toSetup applies to his abilities for the engine (absent while nothing has changed). */
export const devFor = (D, c, id) => { const dv = dvNow(D, c, id); return dv && dv.some((x) => x !== 1) ? G.devArr(D, dv) : undefined; };
/** The season his contract runs to (an index: 0 ends with the first season), from the pack (June of the year, P from
 * the local Transfermarkt dump) or, when the pack does not know it or it ran out before the career, drawn from the
 * dump's contracts by age (P). */
function untilOf(D, c, id) {
  const p = who(D, id);
  if (untilKnown(p)) return p.until - 2027;
  return G.leftDraw(knownAge(p) ? p.age : p?.ga ?? null, dice(c, `ctr:${id}`));
}
/** Whether the pack gives his contract (else it was drawn from the dump's contracts by age: an estimate). Up to June
 * 2036: the dump's longest are real (Nico Williams to 2035, Haaland and Quenda to 2034; English and Spanish law allow
 * past FIFA's five years), and a cap at 2033 drew Quenda's instead and let him go after one season. */
const untilKnown = (p) => p?.until != null && p.until >= 2027 && p.until - 2027 <= 9;
/** Stage 3a fields: development (dv; dc its last change and causes), the contract (until; ue when it is an estimate),
 * minutes the season before (pm: for the first, the pack's last whole season, or its latest in an older pack), the
 * season he joined (j), a league debut still to come
 * (deb: the academy's youngsters, and real men of 21 or under with no league minutes last season, E; a made man from
 * another club or from abroad has none because he was made, not because he never played). */
function growthOf(D, c, id, { j = c.idx, until = null, dv = null, pm } = {}) {
  const p = who(D, id), ps = c.players[id];
  return { dv: dv ? dv.map(r4) : [...ONES], dc: null, until: until ?? Math.max(c.idx, untilOf(D, c, id)), ue: until == null && !untilKnown(p), pm: pm !== undefined ? pm : c.idx === 0 ? p?.last ?? p?.min ?? 0 : null, j,
    deb: Boolean(p?.made && p.club === c.club) || (!p?.made && !p?.min && knownAge(p) && p.age + c.idx <= 21 && !ps?.apps) };
}
function newPlayer(D, id, day, c = null, g = {}) {
  // a habit is three quarters known, an ask half (the same as a friendly), give or take .03 so no two start alike (E)
  const m0 = HABITS.map((on, k) => Math.round(((on ? 0.75 : 0.5) + (hash(`${id}:${k}`) - 0.5) * 0.06) * 1000) / 1000);
  return { d: 0, at: day * 24, sharp: 0.8, fit: 1, fam: [...m0], m0, used: m0.map(() => day), last: day, idle: 0, lm: 0, min: 0, apps: 0, goals: 0, sw: 0, ...bodyOf(D, id, day), ...mindOf(), ...(c && growthOf(D, c, id, g)) };
}
/** Stage 1 fields: keeper or not, the 7- and 28-day loads after pre-season, no injury, no history. */
function bodyOf(D, id, day) { const gk = who(D, id)?.role === 'GK'; return { gk, a: CHRONIC0 * (gk ? GK_LOAD : 1), ch: CHRONIC0 * (gk ? GK_LOAD : 1), pend: 0, ew: day, hd: [], inj: null, hist: [], slow: [] }; }
/** A new career at a club: its pack squad, its usual eleven, a calendar for its league. It starts a week before the
 * first round, after pre-season (sharpness .8 from the friendlies, full fitness). */
export function newCareer(D, { league, club, slot = 1, seed = Math.floor(Math.random() * 2 ** 31) }) {
  guessAges(D);
  const c = { v: SCHEMA, slot, seed, league, club, div: 1, idx: 0, rng: seed >>> 0, template: 'balanced', focus: null, rest: [], team: fromClub(D, club), players: {}, inbox: [], seasons: [], live: null, settle: 0, phase: 'plan', promises: [], made: [], end: null, others: null, gone: [], debuts: [], loans: {}, abroad: {}, tw: null };
  c.jobs = [{ club, league, label: null }];
  c.chem = {};
  c.offers = [];
  c.season = buildSeason(D, c, 0);
  c.jobs[0].label = c.season.label;
  c.board = newBoard(D, c);
  c.day = c.season.rounds[0].day - 7;
  c.now = c.day * 24 + 10;
  for (const p of D.club.get(club)?.squad ?? []) c.players[p.id] = newPlayer(D, p.id, c.day, c);
  c.settle = planFam(D, c);
  advance(D, c);
  startWords(D, c, `You take charge of ${club}.`);
  return c;
}
/** The season's opening words: the format, the first match, the board's aims. */
function startWords(D, c, head) {
  const nf = nextFixture(c), n = leagueGames(c), S = c.season;
  // arriving mid-season, the club has league matches behind it (v1 QA: "38 league matches in the La Liga, the first on
  // Sat 30 Sep" at round 7); "in the La Liga" and "in the Serie A" read wrong, so the league names its own matches
  const done = nf && S.fixtures.filter((f) => f.s && f.cup == null && !f.eu && !f.cc && (f.h === c.club || f.a === c.club)).length;
  // a split whose groups differ (Greece 4, 4 and 6, the Czech league 6, 4 and 6) gives a range until the table splits
  const lo = leagueGames(c, true);
  event(c, head, `${S.label}: ${lo < n ? `${lo} to ${n}` : n} ${D.lgname(c.league).replace(/ \(.*\)$/, '')} matches${done ? `, ${done} played` : ''}${nf ? `, the ${done ? 'next' : 'first'} on ${dateText(nf.day)}` : ''}.${S.note ? ` ${S.note}` : ''}`);
  // arriving mid-season the timetable fits the matches left (QA sweep 2: "meet you after the 6th and the 12th" with 6
  // matches of 34 left): the meetings still to come, the honeymoon's rest carried into next season
  const left = n - (done || 0), meets = MEETINGS.filter((k) => k > (done || 0));
  event(c, `The board's aim for the season: ${c.board.aim.say}`, `They judge you on results after your first ${HONEYMOON} matches${left < HONEYMOON ? `: the ${plural(left, 'league match', 'league matches')} left this season and ${HONEYMOON - left} of next season's` : ''}${meets.length ? `, and meet you after the club's ${meets.map(ordinal).join(' and the ')} match.` : '. Their next word this season is the review at its end.'}`);
  if (c.board.cup) event(c, `In the ${c.season.cup.name} they want you to ${c.board.cup.say.charAt(0).toLowerCase()}${c.board.cup.say.slice(1)}`, `${c.board.cup.why} ${cupSay(D, c.season.league)}`.trim());
  euStart(c);
  ccStart(c);
}
/** The European season's opening words: the competition, his first match there, the board's aim. */
function euStart(c) {
  const S = c.season, U = S.eu;
  if (!U || !U.clubs.includes(c.club) || U.table) return;
  const mine = U.lpFx.map((i) => S.fixtures[i]).filter((f) => (f.h === c.club || f.a === c.club) && !f.s).sort((a, b) => S.rounds[a.r].day - S.rounds[b.r].day), f = mine[0], aim = c.board.eu;
  if (f) event(c, `You are in the ${U.name}: ${mine.length} league-phase match${mine.length === 1 ? '' : 'es'} left, the ${mine.length < U.lp.length ? 'next' : 'first'} on ${dateText(S.rounds[f.r].day)} ${f.h === c.club ? 'at home to' : 'away at'} ${f.h === c.club ? f.a : f.h}.`,
    `${U.clubs.length} clubs in one table: the top 8 go straight to the round of 16, 9th to 24th play off for the other 8 places. ${aim ? `The board: ${aim.say.charAt(0).toLowerCase()}${aim.say.slice(1)} ${aim.why}` : ''}`.trim());
}
/** The coach's league matches this season (the table stages' rounds he plays; knockouts and the cup not counted). A
 * split not made yet counts its largest group's rounds, or with low its smallest group's (his group is not known). */
function leagueGames(c, low = false) {
  const S = c.season, rr = (k, legs) => (k % 2 ? k : k - 1) * legs;
  let n = 0;
  for (const st of S.stages) {
    if (!TABLE_KINDS.has(st.kind)) continue;
    if (st.made) n += S.fixtures.filter((f) => f.st === S.stages.indexOf(st) && f.tie == null && (f.h === c.club || f.a === c.club)).length;
    else n += low && st.kind === 'split' ? Math.min(...st.groups.map(([, k]) => rr(k, st.legs))) : st.slots.length;
  }
  return n;
}
// day: when it happened (injuries and returns inside a block of training days carry their own day, not the block's first)
function event(c, text, why = '', day = c.day) { c.inbox.unshift({ day, text, why }); if (c.inbox.length > 120) c.inbox.length = 120; }

/** The coach's next match (league, knockout or cup), or null when he has none left this season. what: the match in
 * words ("Round 5 of 38", "FA Cup, fourth round"); n: his matches played so far this season. */
export function nextFixture(c) {
  const S = c.season, x = S && SE.nextOf(S, c.club);
  if (!x) return null;
  const { i, f } = x, R = S.rounds[f.r];
  return { i, f, r: f.r, day: R.day, hour: R.hour, home: f.h === c.club, opp: f.h === c.club ? f.a : f.h, what: SE.whatOf(S, f), cup: f.cup != null, eu: Boolean(f.eu), cc: f.cc ?? null, tie: f.tie != null ? S.ties[f.tie] : null, neutral: Boolean(f.n),
    n: S.fixtures.filter((g) => g.s && (g.h === c.club || g.a === c.club)).length };
}
/** The league table that counts now (the current tournament; after a split, its groups in order). */
export const table = (c) => SE.tableOf(c.season);
/** The season's tables as the page shows them: [{ name, rows }], one per split group, zone, conference or division, or
 * the one table. */
export function tables(c) {
  const S = c.season, tb = table(c), G0 = [...S.groups].reverse().find((g) => g.t === S.tt);
  if (!G0) return [{ name: null, rows: tb }];
  return G0.groups.map(([name, g]) => ({ name: name || null, rows: G0.kind === 'split' ? tb.filter((r) => g.includes(r.club)) : F.groupTable(S, S.tt, g.filter((x) => S.clubs.includes(x))) }));
}
export const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`;
/** 'the strongest of 20', 'the 3rd strongest of 20': never 'the 1st strongest'. */
export const strongest = (rank, n) => `the ${rank === 1 ? '' : `${ordinal(rank)} `}strongest of ${n}`;

// ---------- what the coach sees (research section 5: coarse, but what the model uses) ----------
export const freshAt = (ps, t) => 1 - ps.d * Math.exp(-Math.max(0, t - ps.at) / 44.7);
// jet lag: up to LAG of his condition on the day he lands, gone when his body clock has caught up (E: no published effect
// size on match play, research 6; sized as the smallest of the other states, sharpness at 3%)
export const physOf = (ps, t) => freshAt(ps, t) * (1 - 0.03 * (1 - ps.sharp)) * (0.94 + 0.06 * ps.fit) * (1 - LAG * lagLeft(ps, t));
export const freshShown = (f) => { const pct = Math.min(100, Math.round(f * 20) * 5); return { pct, band: pct >= 95 ? 'ready' : pct >= 90 ? 'monitor' : 'rest' }; };
export const SHARP = ['sharp', 'needs a game', 'lacking match rhythm', 'rusty'];
export const sharpIdx = (s) => (s >= 0.8 ? 0 : s >= 0.55 ? 1 : s >= 0.3 ? 2 : 3);
export const grade = (m) => (m >= 0.9 ? 'A' : m >= 0.8 ? 'B' : m >= 0.65 ? 'C' : m >= 0.5 ? 'D' : 'E');
export const GRADE = { A: 'knows it cold', B: 'knows it well', C: 'getting there', D: 'learning it', E: 'new to it' };
/** A drill flatters a player by about 40% over what he shows in a match (design/unknowns/00-SUMMARY.md:50). */
export const inDrills = (m) => Math.min(1, m + 0.8 * m * (1 - m));
export const fitWord = (f) => (f >= 0.99 ? 'full' : f >= 0.96 ? 'a little down' : 'down');
/** Mean familiarity of the eleven's outfield men, per principle. */
export function teamFam(D, c, players = c.players) {
  const ids = xiIds(D, c.team).filter((id) => D.byId.get(id)?.role !== 'GK' && players[id]);
  return PRINCIPLES.map((_, k) => mean(ids.map((id) => players[id].fam[k])));
}
/** How settled the eleven are in the coach's game: their familiarity weighted by how much the plan leans on each. */
function planFam(D, c, players) {
  const w = weights(c.team), m = teamFam(D, c, players), sum = w.reduce((s, x) => s + x, 0);
  return w.reduce((s, x, k) => s + x * m[k], 0) / sum;
}
/** Two principles to drill: what the plan leans on most, times what is left to learn. */
export function suggestFocus(D, c) {
  const w = weights(c.team), m = teamFam(D, c);
  return w.map((x, k) => [x * (1 - m[k]), k]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, k]) => k).sort();
}
export const focusOf = (D, c) => (c.focus?.length ? c.focus : suggestFocus(D, c));

// ---------- training (research 4.4) ----------
/** Five weekly plans (E). Every one keeps the backbone of slotsFor (two hard days in seven, a light taper before the
 * match) and changes what the days hold: x scales a session's running (its load and its injury exposure), swap turns
 * one kind of day into another, words say what the session is. share is the part of the ball-rolling minutes spent
 * on principles (the rest is general play, finishing and set pieces); spread says which principles get it. Sized so
 * a principle drilled in a Tactical week, with match minutes on top, passes .8 in about 7 weeks from .5 (Bromilow:
 * 7.0 +/- 3.2 weeks to about 80%), and in about 10 in a Balanced one. Because the last two days stay light in every
 * week, the week type moves the legs on match day by well under 1%: what it moves is drill time, sharpness, fitness
 * and the injury risk of the training itself (research 2.3; wellness and jumps are back to normal by match day in a
 * tapered week). */
export const TEMPLATES = {
  balanced: { name: 'Balanced', share: 0.15, spread: 'focus', sharp: 1, fit: 0, x: {}, swap: {}, words: {}, say: 'The usual week: two hard days, some time on your focus.' },
  tactical: { name: 'Tactical', share: 0.3, spread: 'focus', sharp: 1, fit: 0, x: { tension: 0.9, duration: 0.8, speed: 0.9 }, swap: {}, words: { tension: 'your focus in small spaces', duration: 'your focus, eleven against eleven', activation: 'walk-through and set pieces' }, say: 'Twice the drill time on your focus; the big-space day is played as shape, so a little less running.' },
  physical: { name: 'Physical', share: 0.05, spread: 'focus', sharp: 2.5, fit: 0.004, x: { tension: 1.25, duration: 1.3, speed: 1.15 }, swap: { off: 'gym' }, words: { tension: 'small spaces, longer sets', duration: 'big spaces, extra runs', speed: 'sprints and the opponent' }, say: 'Longer sets, extra runs and, in a full week, the gym instead of the day off: sharper and fitter, with more risk in training.' },
  recovery: { name: 'Recovery', share: 0.1, spread: 'focus', sharp: 0.75, fit: 0, x: { tension: 0.8, speed: 0.9, activation: 0.9 }, swap: { duration: 'light' }, words: { tension: 'small spaces, shorter sets' }, say: 'The big-space day becomes rondos and shape: about 40% less running and less risk in training, a little less sharpness gained.' },
  prep: { name: 'Match prep', share: 0.2, spread: 'plan', sharp: 1, fit: 0, x: { tension: 0.9, duration: 0.9, speed: 0.9 }, swap: {}, words: { tension: 'small spaces, your plan', duration: 'your plan against their shape', speed: 'their shape at speed', activation: 'their set pieces and ours' }, say: 'Rehearse your plan against this opponent: a little of every principle you use.' },
};
/** High-speed running per session as a share of a match's (Chena 2021, research 2.3); comp is the make-up session for
 * men who did not start (E); light (rondos and shape) and gym (strength, no running to speak of) are ours (E). */
const LOAD = { comp: 0.35, tension: 0.276, duration: 0.497, speed: 0.156, activation: 0.289, light: 0.1, gym: 0.1 };
export const SLOT_WORDS = { rec: 'recovery', off: 'day off', tension: 'small spaces, short bursts', duration: 'big spaces, long runs', speed: 'speed and the opponent', activation: 'activation and set pieces', light: 'rondos and shape, no long runs', gym: 'gym: strength and power' };
/** The days between two matches g days apart: two hard days in a 7-day cycle, one in 6, none shorter (Buchheit). */
export function slotsFor(g) {
  if (g <= 1) return [];
  const end = { 2: [], 3: ['activation'], 4: ['speed', 'activation'], 5: ['off', 'speed', 'activation'], 6: ['off', 'duration', 'speed', 'activation'] }[g];
  if (end) return ['rec', ...end];
  const extra = Array.from({ length: g - 7 }, (_, i) => ['off', 'tension', 'duration'][i % 3]);
  return ['rec', 'off', ...extra, 'tension', 'duration', 'speed', 'activation'];
}
/** A template's days: the backbone with its swaps. A Physical week takes only the day off after recovery, and only
 * in a gap of seven days or more, so a short gap and a break keep their rest. */
export function daysOf(g, T = TEMPLATES.balanced) {
  return slotsFor(g).map((k, i) => (k === 'off' ? (T.swap.off && g >= 7 && i === 1 ? T.swap.off : k) : T.swap[k] ?? k));
}
/** What a day is called in a template's week. */
export const dayWords = (k, T = TEMPLATES.balanced) => T.words[k] ?? SLOT_WORDS[k];
/** A session's running as a share of a match's, before the keeper's half (null for none). */
export const dayLoad = (k, T = TEMPLATES.balanced) => (LOAD[k] == null ? null : LOAD[k] * (k === 'comp' ? 1 : T.x[k] ?? 1));
/** The days that carry drills: not recovery, the day off or the gym. */
const drills = (s) => s !== 'rec' && s !== 'off' && s !== 'gym';
/** Ball-rolling minutes the coach can split in a gap (design/game/07-game-design.md:250). */
const pool = (g) => (g >= 7 ? Math.min(400, 200 + 30 * (g - 7)) : [0, 0, 0, 30, 70, 120, 170][g] ?? 0);
/** Minutes on each principle in each session that carries tactics. */
function perSession(D, c, T, g) {
  const n = daysOf(g, T).filter(drills).length, f = focusOf(D, c);
  const w = T.spread === 'plan' ? weights(c.team) : PRINCIPLES.map((_, k) => (f.includes(k) ? 1 : 0)), sum = w.reduce((s, x) => s + x, 0);
  return PRINCIPLES.map((_, k) => (n && sum ? (T.share * pool(g) * w[k]) / sum / n : 0));
}
const learn = (ps, k, h) => { ps.fam[k] = 1 - (1 - ps.fam[k]) * Math.exp(-h / (2.1 * PRINCIPLES[k].k)); };
/** Fatigue as a debt that fades: half of it is gone in 31 hours, so a full match leaves 3% at 72 hours. */
function addLoad(ps, t, x) { ps.d = ps.d * Math.exp(-Math.max(0, t - ps.at) / 44.7) + x; ps.at = t; }
/** One day for one man; returns the session he did (null for none). An injured man does no session and loses sharpness
 * faster (x.75 a week, research 4.4). */
function dayStep(ps, day, slot, T, per, rested) {
  ewma(ps, day);
  // MD+1: men who played 45 minutes or more recover; the others make up the load they did not get
  const kind = ps.inj || rested || !slot || slot === 'off' ? null : slot === 'rec' ? (ps.lm >= 45 ? null : 'comp') : slot;
  if (kind) {
    const x = dayLoad(kind, T) * (ps.gk ? GK_LOAD : 1);
    addLoad(ps, day * 24 + 10.5, 0.0525 * x);
    if (ps.pend != null) { ps.pend += x; if (kind === 'tension' || kind === 'duration' || kind === 'comp') ps.hd.push(day); }
    ps.sharp = Math.min(1, ps.sharp + 0.004 * T.sharp);
    if (ps.fit < 1) ps.fit = Math.min(1, ps.fit + T.fit);
    if (kind !== 'comp' && drills(kind)) per.forEach((mins, k) => { if (mins > 0) { learn(ps, k, (mins / 60) * 0.6); ps.used[k] = day; } });
  }
  ps.idle = kind ? 0 : ps.idle + 1;
  if (ps.inj) ps.sharp *= 0.75 ** (1 / 7); // a week injured costs a quarter of sharpness
  else if (day - ps.last >= 7) ps.sharp *= 0.85 ** (1 / 7); // a week with no match minutes costs 15% of sharpness
  if (ps.idle >= 7) ps.fit = Math.max(0, ps.fit - 0.0075 / 7); // a week with no training costs .75% of base fitness
  for (let k = 0; k < 6; k++) if (day - ps.used[k] > 14 && ps.fam[k] > ps.m0[k]) ps.fam[k] = ps.m0[k] + (ps.fam[k] - ps.m0[k]) * 0.93 ** (1 / 30);
  return kind;
}
/** The days to the next match. With D (the real week, not a forecast) each session can injure a man, and the
 * injured come back on their day, in words; a forecast only heals them quietly and rolls no dice. */
function runDays(c, nf, T, per, rest, players = c.players, D = null) {
  const g = nf.day - c.day, slots = daysOf(g, T);
  for (let i = 1; i <= g; i++) {
    const day = c.day + i, home = [];
    if (D) { intlDay(D, c, day); othersTo(D, c, day); }
    for (const [id, ps] of Object.entries(players)) {
      if (ps.inj && day >= ps.inj.until) heal(D, c, id, ps, day);
      if (ps.lag && day >= ps.lag.until) delete ps.lag;
      if (ps.duty && day >= ps.duty.from && day < ps.duty.back) { dutyDay(D, c, id, ps, day, home); continue; }
      if (ps.duty && day >= ps.duty.back) backHome(D, c, id, ps, day, home);
      const kind = dayStep(ps, day, i < g ? slots[i - 1] : null, T, per, rest.has(id));
      if (D && kind) trainingRoll(D, c, id, ps, day, kind, T);
    }
    if (D && home.length) homeWords(D, c, home, day);
  }
  // a winter break ends with a camp and friendlies, as pre-season does (E); not for a man still away
  if (g >= CAMP) for (const ps of Object.values(players)) if (!ps.inj && !ps.duty) ps.sharp = Math.max(ps.sharp, 0.8);
}

// ---------- international duty (v1.1 row 8: intl.js; research/11-international-breaks.md) ----------
/** Away with his national team on this day. */
export const away = (ps, day) => Boolean(ps?.duty && day >= ps.duty.from && day < ps.duty.back);
/** A man the coach cannot pick on a day: injured, or away. */
export const outOn = (ps, day) => Boolean(ps?.inj) || away(ps, day);
const LAG = 0.03;
/** What is left of his jet lag at hour t, 1 the day he lands to 0. */
export const lagLeft = (ps, t) => (ps?.lag ? Math.min(1, Math.max(0, (ps.lag.until * 24 + 10 - t) / (ps.lag.days * 24))) : 0);
/** Days of jet lag left on a day, rounded up (0 for none). */
export const lagDays = (ps, day) => (ps?.lag && day < ps.lag.until ? Math.ceil(ps.lag.until - day) : 0);
/** His international duty in a few words for the squad line, his card and the week (null for none). Before a
 * tournament team goes out its day back is not known yet. */
export function dutyText(ps, day) {
  const u = ps?.duty;
  if (!u || day >= u.back) return null;
  const T = u.tour && I.TOURNEYS.find((t) => t.key === u.tour), at = T ? ` at the ${T.name}` : '';
  const back = T && !u.told ? `back ${T.mid ? 'two or three days' : 'three or four weeks'} after their last match` : `back for training ${dateText(u.back)}`;
  return day < u.from ? `Called up by ${u.team}${at}: leaves ${dateText(u.from)}, ${back}` : `Away with ${u.team}${at}, ${back}`;
}
const NO_DRILLS = [0, 0, 0, 0, 0, 0];
/** Every nation's men at the game's clubs, best first: {id, g (keeper, defender, midfielder, forward), lv, age, out}.
 * out(ps): one of the coach's men the nation cannot call (injured on the call-up day); a man of the other clubs of his
 * division is out when injured on day (v1.1 row 13). */
function nationsOf(D, c, out, day = null) {
  const by = {}, seen = new Set();
  const add = (p) => {
    if (!p || seen.has(p.id)) return;
    seen.add(p.id);
    const nat = I.natOf(p.nat), club = nat && clubOf(D, c, p.id);
    if (!club || !D.club.has(club)) return;
    const ps = c.players[p.id];
    (by[nat] ??= []).push({ id: p.id, g: I.GROUP[p.role] ?? 'FW', lv: levelOf(D, c, p.id), age: devAge(c, p), out: Boolean(ps ? out(ps) : day != null && hurtOn(c, club, p.id, day)) });
  };
  for (const p of D.players) add(p);
  for (const p of c.made ?? []) add(p);
  for (const list of Object.values(by)) list.sort((a, b) => b.lv - a.lv);
  return by;
}
/** Each nation's squad for window W (and at a tournament, how far its team goes), named from the men at the game's
 * clubs; the save keeps each nation's squad to carry over. Returns {nat: {went, named, pulled, u21, hurt, t, n}} for
 * the nations of the coach's men. only: the tournaments' nations alone (the summer, when the club is on holiday, or a
 * tournament with no window of its own). */
export function nationSquads(D, c, W, out, only = false, all = false) {
  const by = nationsOf(D, c, out, W.call), mem = (c.intl ??= { last: null, sq: {} }), str = {}, tours = {}, res = {}, mine = (id) => Boolean(c.players[id]);
  for (const [nat, men] of Object.entries(by)) str[nat] = I.strengthOf(men.map((m) => m.lv));
  for (const T of W.tours ?? []) {
    const teams = I.entrants(T, str), r = I.playTourney(T, teams, str, (k) => dice(c, `cup${T.key}:${W.id}:${k}`));
    for (const k of teams) tours[k] ??= { T, ...r[k] };
  }
  for (const [nat, men] of Object.entries(by)) {
    const t = tours[nat] ?? null;
    if (only && !t) continue;
    const n = I.sizeOf(W, Boolean(t)), u = (k) => dice(c, `nt:${W.id}:${nat}:${k}`), prev = mem.sq[nat] ? new Set(mem.sq[nat]) : null, sq = I.pickSquad(men, n, prev, u);
    mem.sq[nat] = sq.named;
    if (!all && !men.some((m) => mine(m.id))) continue;
    const gone = new Set([...sq.went, ...sq.pulled]), u21 = t ? [] : I.pickU21(men.filter((m) => !gone.has(m.id)), nat);
    // his own injured men the nation would have named fit
    const hurt = men.some((m) => m.out && mine(m.id)) ? I.pickSquad(men.map((m) => ({ ...m, out: false })), n, prev, u).named.filter((id) => mine(id) && men.find((m) => m.id === id).out) : [];
    res[nat] = { ...sq, u21, hurt, t, n, men };
  }
  mem.last = W.id;
  return res;
}
/** The duty a call-up gives one of his men: where, the days away, his team's match days, whether he is in its eleven
 * (most of the minutes), the squad's size, and the jet lag he brings home. After a summer tournament the weeks off
 * (restAfter); after one in the European season (the Asian Cup of December 2027, the World Cup of January 2035) back
 * as from a window, a day after his team's last match and one or two of travel, with the host's time zone in his legs
 * (E: the clubs need them; RSTP Annexe 1's 24 or 48 hours). */
function dutyOf(D, c, nat, r, id, W, u21 = false) {
  const same = I.sameConf(nat, c.league), list = u21 ? r.u21 : r.went, gk = (x) => who(D, x)?.role === 'GK', lv = (x) => r.men.find((m) => m.id === x)?.lv ?? 0;
  const base = { nat, team: `${I.natName(nat)}${u21 ? ' Under-21s' : ''}`, top: I.topEleven(list, lv, gk).has(id), k: u21 ? 23 : r.n, same, mins: 0, caps: 0 };
  if (r.t) {
    const T = r.t.T, end = r.t.days.at(-1), t = { from: T.from, games: r.t.days, tour: T.key, stage: r.t.stage };
    if (!T.mid) return { ...base, ...t, back: end + I.restAfter(r.t.stage), lag: 0 };
    const host = T.hosts[0] ?? nat, near = I.sameConf(host, c.league);
    return { ...base, ...t, same: near, back: end + 1 + (near ? 1 : 2), lag: I.jetLag(host, c.league).days, mid: true };
  }
  return { ...base, from: W.a, back: I.backDay(W, same), games: W.games, lag: I.jetLag(nat, c.league).days, u21 };
}
/** Short names for a list of men: each surname, or the whole name where two in the list share one (QA sweep 2: "Borja
 * and Borja (Colombia)", "Espinoza for Borja (LB) ... Lara for Borja on the bench"). */
export function namer(D, ids) {
  const sn = (id) => surname(who(D, id)?.name ?? '?'), by = new Map();
  for (const id of ids) if (id != null) by.set(sn(id), (by.get(sn(id)) ?? new Set()).add(Number(id)));
  return (id) => ((by.get(sn(id))?.size ?? 0) > 1 ? who(D, id)?.name ?? sn(id) : sn(id));
}
/** "a, b and c". */
const andList = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
/** "Saka, Rice and Madueke (England); Saliba (France)". */
function byNation(D, list) {
  const g = {}, nm = namer(D, list.map(([id]) => id));
  for (const [id, team] of list) (g[team] ??= []).push(nm(id));
  return Object.entries(g).map(([team, n]) => `${n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0]} (${team})`).join('; ');
}
/** A day of the coach's real calendar: FIFA's notice comes 15 days before a window (before its first release day), and
 * the nations name their men. A window after his season's last match is the summer's (nextSeason). A tournament with no
 * window of its own says nothing to a club none of whose men it takes. */
function intlDay(D, c, day) {
  const last = c.season.rounds.at(-1)?.day ?? day;
  for (const W of I.windowsNear(day)) {
    if (day < W.call - I.NOTICE || day >= W.call || (c.intl?.last ?? -1) >= W.id || W.call > last) continue;
    const res = nationSquads(D, c, W, (ps) => Boolean(ps.inj), Boolean(W.solo), true), went = [], u21 = [], pulled = [], hurt = [], tour = [], Ts = new Map();
    othersCalled(D, c, awayOf(D, c, W, res), day);
    for (const [nat, r] of Object.entries(res)) {
      const name = I.natName(nat);
      for (const id of r.went) if (c.players[id]) { c.players[id].duty = dutyOf(D, c, nat, r, id, W); (r.t ? tour : went).push([id, name, r.t?.T.name]); if (r.t) Ts.set(r.t.T.key, r.t.T); }
      for (const id of r.u21) if (c.players[id]) { c.players[id].duty = dutyOf(D, c, nat, r, id, W, true); u21.push([id, name]); }
      for (const id of r.pulled) if (c.players[id]) pulled.push([id, name]);
      for (const id of r.hurt) hurt.push([id, name]);
    }
    c.intl.log = [...(c.intl.log ?? []), { w: W.id, went: went.length, u21: u21.length, tour: tour.length, pulled: pulled.length, hurt: hurt.length }].slice(-12);
    if (W.solo && went.length + u21.length + tour.length + pulled.length + hurt.length === 0) continue;
    const when = `${dateText(W.a)} to ${dateText(W.b)}`, backs = [...new Set([...went, ...u21].map(([id]) => c.players[id].duty.back))].sort((a, b) => a - b);
    const Tl = [...Ts.values()], names = andList(Tl.map((T) => `the ${T.name}`)), mid = Tl.some((T) => T.mid), froms = [...new Set(Tl.map((T) => T.from))].sort((a, b) => a - b);
    // a man's team in the list: his nation, and its tournament when two are on at once
    const tl = tour.map(([id, n, t]) => [id, Tl.length > 1 ? `${n}, ${t}` : n]), brk = [went.length && byNation(D, went), u21.length && `under-21s ${byNation(D, u21)}`].filter(Boolean).join('; ');
    const text = went.length + u21.length + tour.length === 0 ? `None of your men ${pulled.length + hurt.length ? 'leaves' : 'is called up'} for ${W.solo ? `the ${W.tours[0].name}` : `the international break (${when})`}.`
      : !tour.length ? `International call-ups for ${when}: ${brk}.`
      : `Called up for ${names}: ${byNation(D, tl)}.${brk ? ` For the international break (${when}): ${brk}.` : ''}`;
    const why = [
      went.length + u21.length && `They leave on ${dateText(W.a)} for up to ${W.games.length} matches and are back for training on ${backs.map((d) => dateText(d)).join(' or ')}${backs.length > 1 ? ' (a day later for those flying home from another continent)' : ''}.`,
      tour.length && `The tournament men leave on ${froms.map((d) => dateText(d)).join(' or ')} and come back ${mid ? "two or three days after their team's last match, as from a break: the tournament is in the middle of the season" : "three weeks after their team's last match, four after a semi-final or the final"}.`,
      pulled.length && `${byNation(D, pulled)} ${pulled.length > 1 ? 'were' : 'was'} named but pulled out, and ${pulled.length > 1 ? 'stay' : 'stays'} with you.`,
      hurt.length && `${byNation(D, hurt)} would have been called but ${hurt.length > 1 ? 'are' : 'is'} injured.`,
      'FIFA\'s rules give the clubs 15 days\' notice and make them let the men go.',
    ].filter(Boolean).join(' ');
    event(c, text, why, day);
  }
}
/** The men each nation takes, by nation (v1.1 row 13): [from, back, why, ids], away from the day they leave to the day
 * they are back for training, as his men are (dutyOf: the days are the nation's, whoever the man). */
function awayOf(D, c, W, res) {
  const out = [];
  for (const [nat, r] of Object.entries(res)) for (const [list, u21] of [[r.went, false], [r.u21 ?? [], true]]) {
    if (!list.length) continue;
    const u = dutyOf(D, c, nat, r, list[0], W, u21), T = u.tour && I.TOURNEYS.find((t) => t.key === u.tour);
    out.push([u.from, u.back, T ? `${u.team} at the ${T.name}` : u.team, list.map(Number)]);
  }
  return out;
}
/** The other clubs of his division lose their men away (awayOf) until they are back. */
function othersCalled(D, c, away, day) {
  const on = trackSet(c);
  for (const [from, back, why, ids] of away) if (back > day) for (const id of ids) {
    const x = clubOf(D, c, id);
    if (on.has(x)) absAdd(D, c, x, [id, Math.max(from, day), back, 'nt', why], day);
  }
}
/** One day away: a match (his minutes from his place in the squad), a session with them, or rest and travel after
 * the last match. National team matches and sessions carry the club's injury rates (P, research 6: 30.3 and 6.5 an
 * hour in a thousand against the club's 30.5 and 5.8), rolled only on the real days. home: who comes back early. */
function dutyDay(D, c, id, ps, day, home) {
  const u = ps.duty, T = TEMPLATES.balanced;
  if (day === u.from && D && ps.inj) { // hurt between the call-up and the Monday: he stays
    event(c, `${who(D, id).name} stays: injured, he cannot join ${u.team}.`, 'His national team is told; he is treated here.', day);
    u.stayed = day;
    delete ps.duty;
    dayStep(ps, day, null, T, NO_DRILLS, false);
    return;
  }
  if (u.games.includes(day) && !ps.inj) {
    dayStep(ps, day, null, T, NO_DRILLS, false);
    const min = I.minutesIn(u.top, ps.gk, u.k, dice(c, `ntm:${id}:${day}`));
    ps.lm = min;
    if (!min) return;
    const x = (min / 90) * (ps.gk ? GK_LOAD : 1);
    addLoad(ps, day * 24 + 22, 0.15 * x);
    ps.pend += x;
    if (min >= 45) ps.hd.push(day);
    ps.sharp = Math.min(1, ps.sharp + (0.12 * min) / 90);
    Object.assign(ps, { last: day, idle: 0 });
    u.mins += min; u.caps++;
    if (D && dutyRoll(D, c, id, ps, day, 'ma', min / 60, `playing for ${u.team} on ${weekday(day)}`)) sentHome(u, day, home, id);
    return;
  }
  // the Monday they travel; the eve of a match activation; the day after one recovery; the rest light sessions; after
  // the last match rest and the trip home (E)
  const last = u.games.at(-1) ?? u.from, slot = ps.inj || day === u.from || day >= last ? null : u.games.includes(day + 1) ? 'activation' : u.games.includes(day - 1) ? 'rec' : 'light';
  const kind = dayStep(ps, day, slot, T, NO_DRILLS, false);
  if (D && kind && dutyRoll(D, c, id, ps, day, 'tr', HOURS[kind], `in training with ${u.team} on ${weekday(day)}`)) sentHome(u, day, home, id);
  // a tournament team out: the words the day after its last match
  if (D && u.tour && day === last + 1 && !u.told) { u.told = true; home.push({ id, out: true }); }
}
/** Hurt on duty: sent home the next day (two from another continent). */
function sentHome(u, day, home, id) { u.back = Math.min(u.back, day + (u.same ? 1 : 2)); u.hurt = true; }
function dutyRoll(D, c, id, ps, day, set, hours, where) {
  const rates = hazards(ps, ageNow(D, c, id), set, day), sum = rates.reduce((s, [, r]) => s + r, 0);
  if (rand(c) >= 1 - Math.exp(-sum * hours)) return false;
  injure(D, c, id, ps, day, draw(c, ps, rates, day, set), where, causesOf(D, c, id, ps, day, set));
  return true;
}
/** Back at the club: his jet lag starts (none after a summer tournament's weeks off); a summer tournament's weeks off
 * cost what the summer off costs everyone (E: nextSeason's .045 of fitness); a tournament in the season costs nothing. */
function backHome(D, c, id, ps, day, home) {
  const u = ps.duty;
  delete ps.duty;
  if (u.lag > 0) ps.lag = { until: u.back + u.lag, days: u.lag };
  if (u.tour && !u.summer && !u.mid) ps.fit = Math.max(0, ps.fit - 0.045);
  if (D) home.push({ id, u });
}
/** Who is back today, and the tournament teams that went out, in words. */
function homeWords(D, c, home, day) {
  const back = home.filter((x) => x.u), out = home.filter((x) => x.out);
  if (back.length) {
    const nm = namer(D, back.map(({ id }) => id)), say = back.map(({ id, u }) => `${nm(id)} (${u.team}${u.tour ? `, ${I.TOURNEYS.find((t) => t.key === u.tour).name}` : ''}: ${u.caps ? `${plural(u.caps, 'match', 'matches')}, ${u.mins} minutes` : 'no minutes'}${u.hurt ? ', sent home injured' : ''}${u.lag > 0 ? `, jet lag for ${plural(Math.ceil(u.lag), 'day')}` : ''})`);
    const lag = back.some(({ u }) => u.lag > 0);
    event(c, `Back from international duty: ${say.join('; ')}.`, `Back for training on ${dateText(day)}.${lag ? ' Jet lag: about a day for each time zone flown east, half a day for each flown west; it costs a little of their legs until their body clock catches up.' : ''}`, day);
  }
  const teams = {};
  for (const { id } of out) { const u = c.players[id]?.duty; if (u) (teams[`${u.team}|${u.tour}`] ??= []).push([id, u]); }
  for (const men of Object.values(teams)) {
    const [, u] = men[0], and = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]), backs = [...new Set(men.map(([, v]) => v.back))].sort((a, b) => a - b);
    event(c, `${u.team} ${I.stageWords(u.stage).replace(/^out/, 'are out')} at the ${I.TOURNEYS.find((t) => t.key === u.tour).name}: ${and(men.map(([id]) => who(D, id).name))} ${men.length > 1 ? 'are' : 'is'} back for training on ${backs.map((d) => dateText(d)).join(' or ')}.`,
      `${men.map(([id, v]) => `${surname(who(D, id).name)}: ${v.caps ? `${plural(v.caps, 'match', 'matches')}, ${v.mins} minutes` : 'no minutes'}`).join('; ')}. ${u.mid ? 'In the middle of the season they come straight back.' : 'After a tournament the men get three weeks off, four after a semi-final or the final.'}`, day);
  }
}
/** The tournaments between the seasons (a league that ends in May: the summer's; a calendar-year league's winter: the
 * Asian Cup of December 2027): each nation's squad drawn for window W, and his men's duties with their teams' runs and
 * their minutes. Returns {yi (the season it is for), w, mid, men: [[id, duty]]}, or null with no such window. */
function summerDraw(D, c, W, out, yi) {
  if (!W) return null;
  // every tournament nation, the other clubs' men too (v1.1 row 13: all, or only the nations with a man of his)
  const res = nationSquads(D, c, W, out, true, true), men = [];
  for (const [nat, r] of Object.entries(res)) for (const id of r.went) {
    const ps = c.players[id];
    if (!ps) continue;
    const u = dutyOf(D, c, nat, r, id, W);
    u.games.forEach((day) => { const m = I.minutesIn(u.top, ps.gk, u.k, dice(c, `ntm:${id}:${day}`)); u.mins += m; if (m) u.caps++; });
    men.push([id, u]);
  }
  c.intl.log = [...(c.intl.log ?? []), { w: W.id, went: 0, u21: 0, tour: men.length, pulled: 0, hurt: 0, summer: true }].slice(-12);
  return { yi, w: W.id, mid: W.tours.some((T) => T.mid), men, away: awayOf(D, c, W, res) };
}
/** At the season's end the nations name their men for the tournaments between the seasons (FIFA's 15 days' notice has
 * come by then, P; the squads picked on the levels the season ended with, E): the news says who goes, and the draw is
 * kept for next season's first day (summerIntl). Returns the news item, or null (v1.1 QA sweep 2: a club's tournament
 * men had no word until next season's first day). */
function summerAhead(D, c) {
  const last = c.season.rounds.at(-1)?.day ?? c.day;
  const W = I.windowsNear(last).find((w) => w.tour && w.call > last && w.call <= last + 120 && (c.intl?.last ?? -1) < w.id);
  const A = summerDraw(D, c, W, (ps) => Boolean(ps.inj && ps.inj.until > W.call), c.season.yi + 1);
  if (!A) return null;
  c.intl.ahead = A;
  if (!A.men.length) return null;
  // the names in the title, each tournament's dates and nations in the words (the screenshot at 1280: four bold lines)
  const Tl = W.tours.filter((T) => A.men.some(([, u]) => u.tour === T.key)), nm = namer(D, A.men.map(([id]) => id));
  const each = Tl.map((T) => `The ${T.name}, ${dateText(T.start)} to ${dateText(T.end)}: ${byNation(D, A.men.filter(([, u]) => u.tour === T.key).map(([id, u]) => [id, u.team]))}.`);
  event(c, `Called up for ${andList(Tl.map((T) => `the ${T.name}`))}: ${andList(A.men.map(([id]) => nm(id)))}.`,
    `${each.join(' ')} They leave on ${dateText(W.call)}. ${A.mid ? "They come back two or three days after their team's last match." : "After their team's last match they get three weeks off, four after a semi-final or the final, so a long run costs part of pre-season."} FIFA's rules give the clubs 15 days' notice and make them let the men go.`);
  return c.inbox[0];
}
/** Next season's first day: how far each of his tournament men's teams went, the weeks off after it and the pre-season
 * he misses (E: pre-season is the six weeks before the first round; sharpness from .3 to the others' .8 and fitness as
 * much of the summer's gain as the share he did). The draw is the season end's (summerAhead); a save from before it
 * draws now. began: the ended season's first match day; a tournament window the season's days did not reach (intlDay)
 * is the summer's. A man sold over the summer goes with his duty. */
function summerIntl(D, c, ended, began = ended) {
  const kept = c.intl?.ahead?.yi === c.season.yi ? c.intl.ahead : null;
  if (c.intl) delete c.intl.ahead;
  const W = kept ? null : I.windowsNear(ended).find((w) => w.tour && w.call > began && w.call <= c.day && (c.intl?.last ?? -1) < w.id);
  const A = kept ?? summerDraw(D, c, W, (ps) => ps.hist.some((h) => h.day <= W.call && h.day + h.days > W.call), c.season.yi);
  if (!A) return;
  othersCalled(D, c, A.away ?? [], c.day);
  const first = c.season.rounds[0].day, lines = [], names = new Set();
  for (const [id, u] of A.men) {
    const ps = c.players[id];
    if (!ps) continue;
    const share = Math.min(1, Math.max(0, (first - u.back) / 42));
    Object.assign(ps, { sharp: 0.3 + 0.5 * share, fit: Math.max(0, ps.fit - 0.1 * (1 - share)) });
    if (u.back > c.day) ps.duty = { ...u, from: c.day, games: [], told: true, summer: true };
    const T = I.TOURNEYS.find((t) => t.key === u.tour);
    names.add(T.name);
    lines.push(`${who(D, id).name} played for ${u.team} at the ${T.name} (${I.stageWords(u.stage)}; ${u.caps ? `he played in ${plural(u.caps, 'match', 'matches')}` : 'he did not play'}) and is back for training on ${dateText(u.back)}${share < 1 ? `, missing ${share <= 0 ? 'all six weeks' : `${plural(Math.round(42 * (1 - share)), 'day')} of the six weeks`} of pre-season` : ''}`);
  }
  if (lines.length) event(c, `${A.mid ? `Between the seasons, ${andList([...names].map((n) => `the ${n}`))}` : "The summer's tournaments"}: ${lines.join('; ')}.`, A.mid ? 'The men come back two or three days after their team\'s last match, short of sharpness, and miss that much of pre-season.' : 'After a tournament the men get three weeks off, four after a semi-final or the final, so they come back short of sharpness and fitness, and miss that much of pre-season.');
}

// ---------- injuries (research 4.7; P measured, E ours) ----------
/** Injury kinds. tr and ma: per 1000 hours in training and in matches. The body regions follow the 4.7 mix (thigh 25%,
 * knee 18%, hip and groin 14%, ankle 14%, other 29%, Aspetar review), the same in training and matches (E). Hamstring
 * 0.52 and 4.99 (P, ECIS per the numbers ledger) and the ACL (P ratio: match 20.8 times training, Walden 2011, PMID
 * 20532869; the level, about one ACL a squad every two seasons, E) are their own numbers; the rest of each region is
 * split by us (E). med: median days out (hamstring 13 P; ACL 260-310 days P; the rest E), sd: the lognormal's spread
 * (E), sized with LAYOFF so the mean lay-off is about 18 days in training and 21 in matches (P) with a median near 8.
 * The measured hamstring rate is a squad's average, history included; the history multipliers below would count that
 * twice, so a man with no history starts at HAM0 of it (E, sized so hamstrings stay near their measured share). */
const HAM0 = 0.75;
const KINDS = {
  hamstring: { name: 'hamstring strain', part: 'hamstring', muscle: true, tr: 0.52 * HAM0, ma: 4.99 * HAM0, med: 13, sd: 0.75 },
  thigh: { name: 'thigh strain', part: 'thigh', muscle: true, tr: 0.25 * 3.4 - 0.52, ma: 0.25 * 23.8 - 4.99, med: 10, sd: 0.9 },
  acl: { name: 'torn ACL', part: 'knee', tr: 0.017, ma: 0.35, days: [260, 310] },
  mcl: { name: 'knee ligament sprain', part: 'knee', tr: 0.07 * 3.4, ma: 0.07 * 23.8, med: 18, sd: 0.8 },
  knee: { name: 'knee injury', part: 'knee', tr: 0.11 * 3.4 - 0.017, ma: 0.11 * 23.8 - 0.35, med: 8, sd: 1.2 },
  groin: { name: 'groin strain', part: 'groin', muscle: true, tr: 0.14 * 3.4, ma: 0.14 * 23.8, med: 9, sd: 1 },
  ankle: { name: 'ankle sprain', part: 'ankle', tr: 0.14 * 3.4, ma: 0.14 * 23.8, med: 9, sd: 1 },
  calf: { name: 'calf strain', part: 'calf', muscle: true, tr: 0.06 * 3.4, ma: 0.06 * 23.8, med: 10, sd: 0.8 },
  knock: { name: 'dead leg', part: 'thigh', tr: 0.12 * 3.4, ma: 0.12 * 23.8, med: 4, sd: 0.9 },
  back: { name: 'back spasm', part: 'back', tr: 0.05 * 3.4, ma: 0.05 * 23.8, med: 5, sd: 1 },
  foot: { name: 'foot injury', part: 'foot', tr: 0.06 * 3.4, ma: 0.06 * 23.8, med: 8, sd: 1.2 },
};
export const INJURY_KINDS = Object.fromEntries(Object.entries(KINDS).map(([k, K]) => [k, { name: K.name, muscle: Boolean(K.muscle) }]));
/** Every non-ACL lay-off is stretched by this (E): it brings the mixture's mean to the measured 18 and 21 days. */
const LAYOFF = 1.05;
/** Match injuries are worse than training ones (contact, speed): their lay-offs x1.15 (E), for the measured 21 days
 * against 18. */
const MATCH_SEV = 1.15;
/** The season the game does not play: friendlies and a pre-season of
 * double sessions. ECIS measured about 50 injuries a squad (P) on clubs playing about 55 matches; the game now plays
 * the league, the domestic cup and Europe, and on Arsenal's seasons with the Champions League the rates alone give
 * about 40, so every hazard carries this factor (E, sized on careercheck's 30 Arsenal seasons for both of ECIS's
 * numbers, 40-55 injuries a squad and 12-14% of man-days out: 1.65 gave 65 and 15.5%, 1.3 gave 55.5 and 13.5%, 1.25
 * gave 50.3 and 12.2% then 50.1 and 11.9% (the run's other dice moved), 1.15 gave 45.8 and 10.8%; 1.27 sits between the
 * two bands' edges). It was 1.65 before the game played the cup and Europe. With the internationals played (v1.1 row 8,
 * their injuries at the same rates) 1.27 gave 52.8 and 12.7%; 1.24 gives 50.9 and 12.4%, back where 1.27 sat before,
 * and 1.22 gave 50.7 and 12.3%. */
const UNSEEN = 1.24;
/** The same hamstring again within two months keeps a man out longer (E, 1.3x). */
const RECUR = 1.3;
/** Session length in hours, so a session's exposure (E: 60-90 minutes); the recovery session of the men who played
 * carries no load and no hazard. */
const HOURS = { comp: 1, tension: 1.25, duration: 1.5, speed: 1, activation: 1, light: 1, gym: 0.5 };
/** Keepers run about half an outfield man's distance (E, as asked): half the load, and a lower hazard (E: a UEFA
 * Champions League cohort found keepers less often injured than any outfield position, an Egyptian one no
 * difference; we take 0.6). */
const GK_LOAD = 0.5, GK_RISK = 0.6;
/** Daily load a regular starter carries after pre-season, in matches' worth of high-speed running (E: a match plus a
 * Balanced week is about 2.2 a week). */
const CHRONIC0 = 0.3;
/** EWMA acute and chronic loads with lambda = 2 / (N + 1), N 7 and 28 days (the standard smoothing, Murray 2017). */
function ewma(ps, day) {
  if (ps.ew == null) return;
  while (ps.ew < day) { const x = ps.pend; ps.pend = 0; ps.a += (2 / 8) * (x - ps.a); ps.ch += (2 / 29) * (x - ps.ch); ps.ew++; }
  ps.hd = ps.hd.filter((d) => d > day - 7);
}
export const acwr = (ps) => (ps.ch > 0.02 ? ps.a / ps.ch : ps.a > 0.02 ? 3 : 1);
/** load = 1 + 0.5 x clamp(ACWR - 1.3, 0, 1) (E: far below Murray's RR, research 4.7). */
const loadX = (ps) => 1 + 0.5 * Math.min(1, Math.max(0, acwr(ps) - 1.3));
/** Older muscles: 1 + 0.03 a year past 28 for muscle injuries (E). */
const ageX = (age) => 1 + 0.03 * Math.max(0, (age ?? 25) - 28);
const since = (ps, k, day) => { let best = null; for (const h of ps.hist) if (h.k === k && (best == null || h.day > best)) best = h.day; return best == null ? null : day - best; };
/** History (P, Green 2020): a hamstring strain 2.7 times as likely after any, 4.8 within two months, 1.7 after an ACL,
 * 1.5 after a calf strain; we take the strongest that applies, not the product (E). After an ACL the other thigh
 * strains are 1.7 times as likely for two years (P, Montiel: 1.6-2.0). */
function histX(ps, k, day) {
  if (k === 'hamstring') { const h = since(ps, 'hamstring', day); return Math.max(h == null ? 1 : h <= 60 ? 4.8 : 2.7, since(ps, 'acl', day) != null ? 1.7 : 1, since(ps, 'calf', day) != null ? 1.5 : 1); }
  if (k === 'thigh') { const a = since(ps, 'acl', day); return a != null && a <= 730 ? 1.7 : 1; }
  return 1;
}
/** Congestion (P, Bengtsson 2013 per the ledger): muscle injuries 1.32 times as likely in a match 4 days or fewer after
 * the last; we apply it to the man who played 45 minutes or more in that last one (E), so a rotated man is spared. */
const congested = (ps, day) => ps.lm >= 45 && day - ps.last <= 4 && day > ps.last;
/** Per-hour hazard of each kind for one man (set 'tr' training, 'ma' match). The coach never sees these numbers. */
function hazards(ps, age, set, day, x = 1) {
  const cong = set === 'ma' && congested(ps, day), L = UNSEEN * loadX(ps) * x * (ps.gk ? GK_RISK : 1);
  return Object.entries(KINDS).map(([k, K]) => [k, (K[set] / 1000) * L * (K.muscle ? ageX(age) * (cong ? 1.32 : 1) : 1) * histX(ps, k, day)]);
}
const ageNow = (D, c, id) => { const p = who(D, id); return p ? ageOf(c, p) : null; };
function gauss(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
/** Which injury, and how long out. The dice: one for the kind, then the lay-off, then (hamstring) whether he keeps a
 * small loss of top speed after (half do, E). r: the dice (the career's, or the other clubs' keyed ones). */
function draw(c, ps, rates, day, set, r = () => rand(c)) {
  const sum = rates.reduce((s, [, x]) => s + x, 0);
  let u = r() * sum, k = rates.at(-1)[0];
  for (const [kk, x] of rates) { if (u < x) { k = kk; break; } u -= x; }
  const K = KINDS[k], recur = k === 'hamstring' && (since(ps, 'hamstring', day) ?? 99) <= 60;
  const days = K.days ? Math.round(K.days[0] + (K.days[1] - K.days[0]) * r()) : Math.max(1, Math.round(K.med * LAYOFF * (set === 'ma' ? MATCH_SEV : 1) * Math.exp(K.sd * gauss(r)) * (recur ? RECUR : 1)));
  return { k, days, recur, slow: k === 'hamstring' && r() < 0.5 };
}
/** The doctor's word on how long: a range that holds the real return day, in days, weeks or months. */
export function backIn(days) {
  if (days <= 5) return days <= 2 ? 'a day or two' : `${days - 1}-${days + 1} days`;
  if (days < 56) { const w = Math.max(1, Math.floor(days / 7)); return `${w}-${w + 1} weeks`; }
  const m = Math.floor(days / 30.4); return `${m}-${m + 1} months`;
}
const WORDN = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
/** The plain causes behind a man's risk, the same multipliers the model uses (research 5: shown as a band and causes). */
function causesOf(D, c, id, ps, day, set) {
  const out = [], age = ageNow(D, c, id), h = since(ps, 'hamstring', day), weeks = (d) => (d < 14 ? `${d} days` : d < 70 ? `${Math.round(d / 7)} weeks` : `${Math.round(d / 30.4)} months`);
  if (h != null) out.push(h <= 60 ? `hamstring ${weeks(h)} ago` : 'an old hamstring strain');
  const a = since(ps, 'acl', day);
  if (a != null) out.push(`torn ACL ${weeks(a)} ago`);
  if (since(ps, 'calf', day) != null && h == null) out.push('an old calf strain');
  if (acwr(ps) > 1.3) {
    const n = ps.hd.filter((d) => d > day - 6).length + (set === 'ma' ? 1 : 0);
    const back = ps.hist.some((x) => x.day + x.days > day - 21 && x.day + x.days <= day);
    out.push(n >= 3 ? `${WORDN[n] ?? `${n}th`} hard day in six` : back ? 'back from injury: load up sharply' : 'load up sharply this week');
  }
  if (set === 'ma' && congested(ps, day)) out.push(`played ${day - ps.last} days ago`);
  if (age != null && age >= 31) out.push(`${age}: older muscles`);
  return out;
}
/** How likely a man is to get injured in the next match, as the staff say it: a band and its causes (the hazard stays
 * hidden). players: a forecast's, so the load is the one at kick-off. */
export function riskOf(D, c, id, players = c.players) {
  const ps = players[id], nf = nextFixture(c), day = nf ? nf.day : c.day;
  if (!ps || ps.inj) return null;
  const g = ps.gk ? GK_RISK : 1, base = Object.values(KINDS).reduce((s, K) => s + K.ma / 1000, 0) * g * UNSEEN; // a man with nothing against him
  const m = hazards(ps, ageNow(D, c, id), 'ma', day).reduce((s, [, r]) => s + r, 0) / base;
  return { band: m < 1.15 ? 'low' : m < 1.6 ? 'raised' : 'high', causes: causesOf(D, c, id, ps, day, 'ma') };
}
/** Expected injuries in his next match's 90 minutes (all kinds, or only muscle ones): for checks, never shown. */
export function matchHazard(D, c, id, muscle = false) {
  const ps = c.players[id], nf = nextFixture(c);
  if (!ps || !nf) return 0;
  return hazards(ps, ageNow(D, c, id), 'ma', nf.day).reduce((s, [k, r]) => s + (!muscle || KINDS[k].muscle ? r * 1.5 : 0), 0);
}
/** He is hurt: record it, write it to the inbox with its cause, and plan his return. */
function injure(D, c, id, ps, day, d, where, causes) {
  ps.inj = { k: d.k, day, until: day + d.days, where, slow: d.slow, recur: d.recur, back: backIn(d.days) };
  ps.hist.push({ k: d.k, day, days: d.days, set: where.startsWith('in training') ? 'tr' : 'ma' });
  c.injuries = (c.injuries ?? 0) + 1;
  const p = who(D, id), K = KINDS[d.k];
  event(c, `${p.name} is injured: ${d.recur ? `the same ${K.name} again` : `${/^[aeiou]/.test(K.name) ? 'an' : 'a'} ${K.name}`}, out ${ps.inj.back}.`,
    `${cap(where)}. ${causes.length ? `What raised his risk: ${causes.join('; ')}.` : 'Nothing raised his risk: bad luck.'}`, day);
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** Back from injury: he trains again. Match sharpness he must win back; a hamstring can leave half a yard (E), an ACL
 * two seasons a little slower, for good past 25 (E, sized to the LaLiga ACL study). */
function heal(D, c, id, ps, day, summer = false) {
  const inj = ps.inj, K = KINDS[inj.k];
  ps.inj = null;
  if (inj.slow) ps.slow.push({ f: 0.99, n: 10 });
  if (inj.k === 'acl') ps.slow.push(D && (ageNow(D, c, id) ?? 0) > 25 ? { f: 0.98 } : { f: 0.98, s: c.idx + 2 });
  if (!D) return;
  const p = who(D, id), after = `${inj.slow ? ' He is a touch short of his top speed for about ten matches.' : ''}${inj.k === 'acl' ? ` He may never be quite as quick again${(ageNow(D, c, id) ?? 0) > 25 ? '' : ', though at his age it should come back in two seasons'}.` : ''}`;
  // healed in the summer break: he starts pre-season with the others, and the days to the first session are not days out
  if (summer) return event(c, `${p.name} is fit again: his ${K.name} healed over the summer.`, `He starts pre-season with the others.${after}`);
  event(c, `${p.name} is back in training after ${day - inj.day} days out (${K.name}).`,
    `${cap(SHARP[sharpIdx(ps.sharp)])}: games bring that back.${after} The first weeks back carry a load spike: his body has lost what it was used to.`, day);
}
/** A session's dice. */
function trainingRoll(D, c, id, ps, day, kind, T) {
  const rates = hazards(ps, ageNow(D, c, id), 'tr', day, kind === 'comp' ? 1 : T.x[kind] ?? 1), sum = rates.reduce((s, [, r]) => s + r, 0);
  if (rand(c) >= 1 - Math.exp(-sum * HOURS[kind])) return;
  injure(D, c, id, ps, day, draw(c, ps, rates, day, 'tr'), `in training on ${weekday(day)} (${kind === 'comp' ? 'a make-up session' : dayWords(kind, T)})`, causesOf(D, c, id, ps, day, 'tr'));
}
/** The eleven's injuries in the coach's next match, rolled before kick-off so the engine can take a man off at his
 * minute: [{id, slot (his place in the eleven), min, k (the injury), days, ...}]. Each man's hazard runs while he is on: a man taken off or
 * sent off before his minute was spared. */
export function matchInjuries(D, c, ids) {
  const nf = nextFixture(c), out = [];
  if (!nf) return out;
  ids.forEach((id, k) => {
    const ps = c.players[id];
    if (!ps) return;
    const rates = hazards(ps, ageNow(D, c, id), 'ma', nf.day), sum = rates.reduce((s, [, r]) => s + r, 0);
    const hours = -Math.log(1 - rand(c)) / sum;
    if (hours >= 1.5) return;
    out.push({ id: Number(id), slot: k, min: Math.max(1, Math.min(90, Math.ceil(hours * 60))), ...draw(c, ps, rates, nf.day, 'ma'), causes: causesOf(D, c, id, ps, nf.day, 'ma') });
  });
  return out;
}
/** The best unused bench man for an injured man's place: a keeper for a keeper, else the best outfield fit. */
function benchFor(D, setup, k, label, used, lv = (id) => who(D, id)?.level ?? 0) {
  const gk = setup.players[k].role === 'GK';
  let best = -1, bs = -Infinity;
  setup.bench.forEach((p, b) => {
    if (used.has(b) || (p.role === 'GK') !== gk) return;
    const s = lv(p.id) * (label ? suit(fit(D, label, who(D, p.id))) : 1);
    if (s > bs) { bs = s; best = b; }
  });
  return best;
}
/** Turns the injuries rolled before kick-off into the engine's substitutions, against the match as last played: a man
 * already off or sent off before his minute is spared; otherwise the best unused bench man comes on at the next dead
 * ball, or he plays on when no change is left. `happened` is what applyMatch counts; `notes` go in the match feed. */
export function injuryPlan(D, inj, setup, meta, mine, formation, lv) {
  const orders = [], notes = [], happened = [];
  if (!meta || !inj?.length) return { orders, notes, happened };
  const subK = meta.kinds.indexOf('substitution'), used = new Set(), L = formation ? labels(D, formation) : [];
  for (const x0 of [...inj].sort((a, b) => a.min - b.min)) {
    // by id: a held match restarted with another eleven spares a man who no longer starts
    const x = { ...x0, slot: setup.players.findIndex((p) => p.id === x0.id) };
    if (x.slot < 0) continue;
    const i = mine * 11 + x.slot, tick = x.min <= 45 ? x.min * 1800 : meta.half_tick + (x.min - 45) * 1800;
    let man = setup.players[x.slot], n = 0;
    for (const e of meta.events) {
      if (e[0] >= tick) break;
      if (e[1] !== subK || Math.floor(e[2] / 11) !== mine) continue;
      // the coach's changes count here; our own earlier injury changes are counted once, in orders
      if (!orders.some((o) => o.kind.Sub[0] === e[2] - mine * 11 && 100 + o.kind.Sub[1] === e[6])) n++;
      if (e[6] >= 100 && setup.bench[e[6] - 100]) { used.add(e[6] - 100); if (e[2] === i) man = setup.bench[e[6] - 100]; }
    }
    if (man.id !== x.id || meta.sent_off.some(([t, a]) => a === i && t < tick)) continue;
    const b = n + orders.length < 5 ? benchFor(D, setup, x.slot, L[x.slot], used, lv) : -1;
    if (b >= 0) { used.add(b); orders.push({ tick, team: mine, kind: { Sub: [x.slot, b] } }); }
    // the note says what the replay shows: the change if the engine made it, else he plays on
    const done = b >= 0 && meta.events.some((e) => e[0] >= tick && e[1] === subK && e[2] === i && e[6] === 100 + b);
    happened.push({ ...x, off: done });
    notes.push([tick, mine, done ? `${man.name} is injured; ${setup.bench[b].name} comes on` : `${man.name} is injured${b >= 0 ? '' : ' and plays on: no changes left'}`]);
  }
  return { orders, notes, happened };
}
/** After a match, the men whose time was not covered before kick-off (those who came on) get their dice on the
 * minutes they played; what they pick up is found at the post-match check, with no minute. */
function postMatchRolls(D, c, nf, minutes, rolled) {
  for (const [id, min] of Object.entries(minutes)) {
    const ps = c.players[id];
    if (!ps || !min || rolled.has(Number(id)) || ps.inj) continue;
    const rates = hazards(ps, ageNow(D, c, id), 'ma', nf.day), sum = rates.reduce((s, [, r]) => s + r, 0);
    if (rand(c) >= 1 - Math.exp((-sum * min) / 60)) continue;
    injure(D, c, id, ps, nf.day, draw(c, ps, rates, nf.day, 'ma'), `found at the post-match check after ${nf.home ? 'the home match with' : 'the match at'} ${nf.opp}`, causesOf(D, c, id, ps, nf.day, 'ma'));
  }
}
/** The men in the coach's matchday squad who cannot play: [{id, at}] with at a place label or 'bench', and away (his
 * team) for a man with his country or ban for a suspended one. */
export function unfit(D, c, t = c.team, players = c.players) {
  const out = [], day = matchDay(c), f = nextFixture(c)?.f, no = (id) => outOn(players[id], day) || Boolean(banOf(players[id], f)), tag = (id) => (players[id]?.inj ? {} : away(players[id], day) ? { away: players[id].duty.team } : { ban: true });
  for (const l of labels(D, t.formation)) if (no(t.slots[l])) out.push({ id: t.slots[l], at: l, ...tag(t.slots[l]) });
  for (const id of t.bench) if (id && no(id)) out.push({ id, at: 'bench', ...tag(id) });
  return out;
}
/** The day of the coach's next match (today between matches when there is none): who is away is read on it. */
const matchDay = (c) => nextFixture(c)?.day ?? c.day;
/** Fill each injured man's place with the best fit man (a bench man may step up), then the bench from the rest.
 * Returns what changed, [{out, in, at}], for the coach to read: nothing is ever swapped without a word. */
export function fillGaps(D, c, t = c.team, players = c.players) {
  const gone = unfit(D, c, t, players);
  if (!gone.length) return [];
  const day = matchDay(c), f = nextFixture(c)?.f, no = (id) => outOn(players[id], day) || Boolean(banOf(players[id], f));
  const fitMen = squadOf(D, c).filter((p) => players[p.id] && !no(p.id)), bench = t.bench.map((id) => (id && !no(id) ? id : null)), swaps = [];
  for (const g of gone) if (g.at !== 'bench') delete t.slots[g.at];
  t.bench = [];
  fillSlots(D, t, fitMen);
  const xi = new Set(Object.values(t.slots));
  t.bench = bench.map((id) => (xi.has(id) ? null : id));
  fillBench(D, t, fitMen);
  for (const g of gone) if (g.at !== 'bench') swaps.push({ out: g.id, in: t.slots[g.at], at: g.at });
  const was = new Set(bench.filter(Boolean)), now = t.bench.filter((id) => id && !was.has(id));
  gone.filter((g) => g.at === 'bench').forEach((g, k) => swaps.push({ out: g.id, in: now[k] ?? null, at: 'bench' }));
  for (const id of bench) if (id && xi.has(id)) { const k = now.find((x) => !swaps.some((s) => s.in === x)); swaps.push({ out: id, in: k ?? null, at: 'bench', up: true }); }
  return swaps;
}
/** Swaps in words: "Smith for Jones (RB)". */
export const swapText = (D, swaps) => { const nm = namer(D, swaps.flatMap((s) => [s.in, s.out])); return swaps.map((s) => (s.up ? `${s.in ? nm(s.in) : 'nobody'} onto the bench` : `${s.in ? nm(s.in) : 'nobody'} for ${nm(s.out)}${s.at === 'bench' ? ' on the bench' : ` (${s.at})`}`)).join(', '); };
/** His top speed after an injury (1 when nothing lingers). */
export const speedOf = (ps) => (ps.slow ?? []).reduce((s, x) => s * x.f, 1);
export const injuryName = (k) => KINDS[k]?.name ?? k;
// ---------- the other clubs' absences (v1.1 row 13) ----------
/** The other clubs of his division field the men they have, as he does: injured at his men's rates (training on
 * their own calendar's week, matches for the eleven they field; the same kinds and lay-offs), away with their
 * nations (the same squads the nations pick), and a man sent off against him banned for his club's next match. The
 * save keeps only who is out: c.abs = {d: the last day rolled, x: {club: [[id, from, until, k, w]]}}, out from day
 * from up to (not on) day until; k an injury kind (w 'tr' or 'ma'), 'nt' (w his team) or 'red' (suspended, w why:
 * '' sent off, 'y<n>' his nth yellow, '2y', 'r'). Their men's load,
 * history and congestion are not followed, so their hazards carry ABS.inj instead (E: sized so their injured a club
 * on a match day match his men's in the same careers, careercheck); the minutes of the men who come on go to the
 * eleven (E). Their cards: the eleven each fields, at the rates his men get them (cards.js), each club's counts in
 * c.abs.y = {club: {id: {counter: n}}} for the season (c.abs.yi). */
// on: off only for careercheck's measure of what it moves; log: careercheck's list of every man out, when set
export const ABS = { on: true, inj: 1.13, log: null };
const NOHIST = { hist: [] };
const absOf = (c) => (c.abs ??= { d: null, x: {} });
/** The clubs whose men the game follows out: his division's others. */
const TRACK = new WeakMap();
function trackSet(c) {
  const S = c.season;
  if (!S) return new Set();
  let t = TRACK.get(S);
  if (!t || t.club !== c.club) TRACK.set(S, (t = { club: c.club, set: new Set((S.clubs ?? []).filter((n) => n !== c.club)) }));
  return t.set;
}
/** Each club's match days this season, sorted (a cup round drawn later adds its day). */
const MDAYS = new WeakMap();
function matchDays(S, x) {
  let m = MDAYS.get(S);
  if (!m || m.n !== S.fixtures.length) {
    m = { n: S.fixtures.length, by: new Map() };
    for (const f of S.fixtures) { const d = S.rounds[f.r].day; for (const y of [f.h, f.a]) if (y) { if (!m.by.has(y)) m.by.set(y, []); m.by.get(y).push(d); } }
    for (const v of m.by.values()) v.sort((a, b) => a - b);
    MDAYS.set(S, m);
  }
  return m.by.get(x) ?? [];
}
/** A club's hours of training on a day: the week between its matches (slotsFor), a recovery day half an hour for the
 * squad (E: the men who played rest, the others make up), a normal week before its first match (the pre-season before
 * it is in UNSEEN), none after its last or on a match day. */
function trainHours(S, x, d) {
  const ds = matchDays(S, x);
  let i = 0;
  while (i < ds.length && ds[i] < d) i++;
  if (i >= ds.length || ds[i] === d) return 0;
  const n = ds[i], p = i > 0 ? ds[i - 1] : n - 7;
  if (d <= p) return 0;
  const s = slotsFor(n - p)[d - p - 1];
  return s === 'rec' ? 0.5 : HOURS[s] ?? 0;
}
/** A club's men with their hazards an hour in training and in matches: his men's rates by kind, age (muscles) and
 * keeper, with ABS.inj on top. */
const MEN = new WeakMap();
function menOf(D, c, x) {
  const o = c.others?.[x], ids = o ? o.sq.map(([id]) => Number(id)) : (D.club.get(x)?.squad ?? []).map((p) => p.id).filter((id) => clubOf(D, c, id) === x);
  let m = MEN.get(c);
  if (!m || m.idx !== c.idx || m.inj !== ABS.inj) MEN.set(c, (m = { idx: c.idx, inj: ABS.inj, by: new Map() }));
  const key = `${ids.length}:${ids.reduce((s, id) => s + id, 0)}`;
  let e = m.by.get(x);
  if (!e || e.key !== key) {
    e = { key, men: ids.map((id) => { const p = who(D, id), age = p ? ageOf(c, p) : null, L = UNSEEN * ABS.inj * (p?.role === 'GK' ? GK_RISK : 1);
      const of = (set) => Object.entries(KINDS).map(([k, K]) => [k, (K[set] / 1000) * L * (K.muscle ? ageX(age) : 1)]), tr = of('tr'), ma = of('ma'), sum = (r) => r.reduce((s, [, v]) => s + v, 0);
      return { id, tr, ma, trs: sum(tr), mas: sum(ma) }; }).filter((y) => who(D, y.id)) };
    m.by.set(x, e);
  }
  return e.men;
}
/** A club's men out on a day: id -> his record. */
function outMap(c, x, d) {
  const m = new Map();
  for (const r of c.abs?.x?.[x] ?? []) if (r[1] <= d && d < r[2] && !m.has(r[0])) m.set(r[0], r);
  return m;
}
/** Injured on a day (not away, not banned): the nations do not call such a man. */
const hurtOn = (c, x, id, d) => (c.abs?.x?.[x] ?? []).some((r) => r[0] === Number(id) && r[3] !== 'nt' && r[3] !== 'red' && r[1] <= d && d < r[2]);
function absAdd(D, c, x, r, day) {
  const A = absOf(c);
  (A.x[x] ??= []).push(r);
  ABS.log?.push([c.idx ?? 0, x, ...r]);
  if ((MEAN.get(c)?.d ?? -Infinity) >= r[1]) MEAN.delete(c);
  absNews(D, c, x, r, day);
}
/** n injuries among men by their hazard (s: 'trs' or 'mas'), each a different man, from keyed dice. */
function hurtSome(D, c, x, men, set, key, day, from) {
  const s = set === 'tr' ? 'trs' : 'mas', pool = [...men];
  let tot = pool.reduce((a, y) => a + y[s], 0) * (set === 'tr' ? trainHours(c.season, x, day) : 1.5);
  // the count: Poisson on the club's whole hazard
  let u = dice(c, key), p = Math.exp(-tot), cum = p, n = 0;
  while (u > cum && n < pool.length) { n++; p *= tot / n; cum += p; }
  for (let j = 0; j < n && pool.length; j++) {
    const w = pool.reduce((a, y) => a + y[s], 0);
    let v = dice(c, `${key}:m${j}`) * w, k = pool.length - 1;
    for (let i = 0; i < pool.length; i++) { if (v < pool[i][s]) { k = i; break; } v -= pool[i][s]; }
    const y = pool.splice(k, 1)[0];
    let q = 0;
    const dr = draw(c, NOHIST, y[set], day, set, () => dice(c, `${key}:${j}:${q++}`));
    absAdd(D, c, x, [y.id, from, from + dr.days, dr.k, set], day);
  }
  return n;
}
/** The other clubs' days up to day d: each club's training (one draw a club a day on the men there), and the records
 * of the men back three weeks before it dropped (a match of the days before, settled late, still sees them). */
export function othersTo(D, c, d) {
  const S = c.season, A = absOf(c);
  if (!S) return;
  const lo = (A.d ??= Math.min(d, c.day) - 1) + 1;
  if (d < lo) return;
  for (let day = lo; day <= d; day++) for (const x of trackSet(c)) {
    if (!trainHours(S, x, day)) continue;
    const out = outMap(c, x, day);
    hurtSome(D, c, x, menOf(D, c, x).filter((y) => !out.has(y.id)), 'tr', `ab:${x}:${day}`, day, day);
  }
  A.d = d;
  for (const [x, rs] of Object.entries(A.x)) { const k = rs.filter((r) => r[2] > d - 21); if (k.length < rs.length) { if (k.length) A.x[x] = k; else delete A.x[x]; } }
}
/** A club's match on day d: the eleven it fields carries the match hazard for 90 minutes; an injury keeps a man out
 * from the next day. f: the fixture, whose cards that eleven gets from rates (cards given: the engine's instead). */
function matchRoll(D, c, x, d, f = null, cards = null) {
  if (!trackSet(c).has(x)) return;
  const t = fielded(D, c, x, d), xi = new Set(xiIds(D, t).map(Number));
  hurtSome(D, c, x, menOf(D, c, x).filter((y) => xi.has(y.id)), 'ma', `abm:${x}:${d}`, d, d + 1);
  if (f) bookOthers(D, c, x, f, d, cards ?? rollCards(c, t, null, c.league, `cd:${x}:${d}`));
}
/** The team sheet a club's manager names on a day: its usual one, each man out replaced by the best fit of the men
 * there (team.js fillSlots: the picker of its usual eleven and of the coach's assistant, fillGaps), then the bench. */
export function fielded(D, c, x, d) {
  const t0 = teamOf(D, c, x), out = outMap(c, x, d), no = (id) => id != null && out.has(Number(id));
  if (!out.size || ![...Object.values(t0.slots), ...t0.bench].some(no)) return t0;
  const t = structuredClone(t0), bench = t.bench.map((id) => (no(id) ? null : id));
  for (const [l, id] of Object.entries(t.slots)) if (no(id)) delete t.slots[l];
  const fitMen = rosterOf(D, c, x).filter((p) => !no(p.id));
  t.bench = [];
  fillSlots(D, t, fitMen);
  const xi = new Set(Object.values(t.slots));
  t.bench = bench.map((id) => (xi.has(id) ? null : id));
  fillBench(D, t, fitMen);
  return t;
}
/** How far below its usual eleven's level the eleven a club fields on a day falls (0 with none of the eleven out):
 * kept by club and the men of its eleven out for the season (a club's sheet that changes, a January signing, starts
 * again). */
const SHORT = new WeakMap();
export function shortfall(D, c, x, d) {
  const out = outMap(c, x, d);
  if (!out.size) return 0;
  const t0 = teamOf(D, c, x);
  if (!xiIds(D, t0).some((id) => out.has(Number(id)))) return 0;
  let m = SHORT.get(c);
  if (!m || m.idx !== c.idx) SHORT.set(c, (m = { idx: c.idx, by: new Map() }));
  const k = `${x}|${[...out.keys()].sort((a, b) => a - b).join(',')}`, t = c.others?.[x]?.team ?? null;
  let e = m.by.get(k);
  if (!e || e.t !== t) m.by.set(k, (e = { t, v: xiNow(D, c, t0) - xiNow(D, c, fielded(D, c, x, d)) }));
  return e.v;
}
/** The division's mean shortfall on a day, kept until a man out that day is added (absAdd). */
const MEAN = new WeakMap();
function meanShort(D, c, d) {
  const e = MEAN.get(c);
  if (e && e.d === d && e.S === c.season && e.club === c.club) return e.v;
  const xs = [...trackSet(c)], v = xs.length ? xs.reduce((s, x) => s + shortfall(D, c, x, d), 0) / xs.length : 0;
  MEAN.set(c, { d, S: c.season, club: c.club, v });
  return v;
}
/** A club's usual sheet (clubTeam), the pack's kept while the game has no summer of its own for it: read only. */
const PACKT = new WeakMap();
function teamOf(D, c, x) {
  const o = c.others?.[x]?.team;
  if (o) return o;
  let m = PACKT.get(D);
  if (!m) PACKT.set(D, (m = new Map()));
  if (!m.has(x)) m.set(x, clubTeam(D, c, x));
  return m.get(x);
}
/** What the men out move a club's strength by on day d, in units of sd: its eleven's shortfall against the mean of
 * the division's that day, so the league's scale stays where it was (a club the game does not follow stands at the
 * mean; the coach's own eleven, already the one he can field, gets the mean back). */
export function absShift(D, c, x, d, sd) {
  if (d == null || !ABS.on || !c.season) return 0;
  othersTo(D, c, d);
  const m = meanShort(D, c, d);
  if (x === c.club) return m / sd;
  return trackSet(c).has(x) ? -(shortfall(D, c, x, d) - m) / sd : 0;
}
/** The day a fixture is played. */
const fday = (S, f) => (f ? S.rounds[f.r]?.day ?? null : null);
/** season.js's other matches with the men each club has: strength on the match day, then the match's injuries. */
function absCtx(D, c, at, ctx) {
  const S = c.season, { score, extra } = ctx;
  ctx.score = (h, a, f) => {
    at.d = fday(S, f);
    const r = score(h, a, f);
    at.d = null;
    const d = fday(S, f);
    if (d != null) { matchRoll(D, c, h, d, f); matchRoll(D, c, a, d, f); }
    return r;
  };
  ctx.extra = (h, a, f) => { at.d = fday(S, f); const r = extra(h, a, f); at.d = null; return r; };
  return ctx;
}
/** After his match: his opponent's men injured in it (the eleven it fielded, as in the other matches) and their cards
 * (cards: the engine's, cardsOf, or 'rates' for a match from strength), booked under the competition's rules. Without cards, the men sent off
 * (sent) are banned for its next match (one match, a second yellow's ban). */
function oppAfter(D, c, nf, sent, cards) {
  if (!trackSet(c).has(nf.opp)) return;
  if (cards === 'rates') return matchRoll(D, c, nf.opp, nf.day, nf.f);
  matchRoll(D, c, nf.opp, nf.day);
  if (cards) return bookOthers(D, c, nf.opp, nf.f, nf.day, cards);
  const next = matchDays(c.season, nf.opp).find((y) => y > nf.day);
  if (next != null) for (const id of new Set(sent.map(Number))) absAdd(D, c, nf.opp, [id, nf.day + 1, next + 1, 'red', ''], nf.day);
}
/** The men of one side sent off in an engine match (meta.sent_off), followed through its substitutions. */
export function sentOff(meta, setup, side) {
  const sub = meta.kinds.indexOf('substitution'), out = [];
  for (const [t, i] of meta.sent_off ?? []) {
    if (Math.floor(i / 11) !== side) continue;
    let man = setup.players[i % 11];
    for (const e of meta.events) { if (e[0] > t) break; if (e[1] === sub && e[2] === i && e[6] >= 100 && setup.bench[e[6] - 100]) man = setup.bench[e[6] - 100]; }
    if (man?.id != null) out.push(Number(man.id));
  }
  return out;
}
// ---------- cards and suspensions (v1.1 row 15: cards.js; research/15-cards-and-suspensions.md) ----------
/** careercheck: every ban as it is given, {club, comp, n, why} (his men under his club), when set. */
export const CARDS = { log: null };
/** The rules for a fixture of the coach's season: his league's, his division's (England's second tiers' cut-off). */
const rulesFor = (c, f) => CD.rulesOf(c.season, f, c.league, c.div ?? 1);
/** A club's league match number with fixture f: its league matches played, f counted. */
const lgNo = (S, x, f) => S.fixtures.filter((g) => (g.s || g === f) && (g.h === x || g.a === x) && CD.compOf(g) === 'lg').length;
/** The ban a man serves in a fixture's competition (the first that covers it), or null. */
export const banOf = (ps, f) => (f && ps?.ban?.length ? ps.ban.find((b) => CD.covers(b.scope, CD.compOf(f))) ?? null : null);
/** A ban in words: "3 matches left in the league and the FA Cup, for a straight red". */
export const banText = (c, b) => `${plural(b.n, 'match', 'matches')} left in ${CD.compName(c.season, b.scope)}, for ${b.why === 'y' ? 'his yellow cards' : b.why === '2y' ? 'a second yellow' : 'a straight red'}`;
/** Whether his next yellow in the next fixture's competition brings a ban. */
export function oneFromBan(c, ps, f = nextFixture(c)?.f) {
  if (!f || !ps || !c.season || banOf(ps, f)) return false;
  const R = rulesFor(c, f);
  return CD.yellowBan(R.y, (ps.bk?.[R.key] ?? 0) + 1, lgNo(c.season, c.club, f)) > 0;
}
/** The cards an eleven gets from rates (t: its sheet; minutes: id -> minutes, all 90 for the eleven when null;
 * placeOf: id -> a place label, for the men who came on): {y, y2, r}. */
function rollCards(c, t, minutes, league, key, placeOf = null) {
  const out = { y: [], y2: [], r: [] }, place = { ...Object.fromEntries(Object.entries(t.slots).filter(([, id]) => id).map(([l, id]) => [id, l])), ...placeOf };
  for (const [id, min] of minutes ? Object.entries(minutes) : Object.values(t.slots).filter(Boolean).map((id) => [id, 90])) {
    const k = CD.cardOf(id, String(place[id] ?? 'CM'), min, league, (j) => dice(c, `${key}:${id}:${j}`));
    if (k === 'y') out.y.push(Number(id));
    else if (k === '2y') out.y2.push(Number(id));
    else if (k === 'r') out.r.push(Number(id));
  }
  return out;
}
/** The cards of one side in an engine match (meta: its yellow and red card events), each man followed through the
 * changes as sentOff does: {y: booked and not sent off for a second, y2: sent off for a second yellow, r: straight
 * reds (a man booked first is in y too)}. */
export function cardsOf(meta, setup, side) {
  const Y = meta.kinds.indexOf('yellow card'), Rd = meta.kinds.indexOf('red card'), sub = meta.kinds.indexOf('substitution');
  const manAt = (i, t) => {
    let man = setup.players[i % 11];
    for (const e of meta.events) { if (e[0] > t) break; if (e[1] === sub && e[2] === i && e[6] >= 100 && setup.bench[e[6] - 100]) man = setup.bench[e[6] - 100]; }
    return man?.id != null ? Number(man.id) : null;
  };
  const yc = new Map(), y = new Set(), y2 = new Set(), r = new Set();
  for (const e of meta.events ?? []) {
    if ((e[1] !== Y && e[1] !== Rd) || Y < 0 || Math.floor(e[2] / 11) !== side) continue;
    const id = manAt(e[2], e[0]);
    if (id == null) continue;
    if (e[1] === Y) { yc.set(id, (yc.get(id) ?? 0) + 1); y.add(id); }
    else if ((yc.get(id) ?? 0) >= 2) { y2.add(id); y.delete(id); } else r.add(id);
  }
  return { y: [...y], y2: [...y2], r: [...r] };
}
/** The next fixtures of a club after day d that a ban's scope covers, by day. */
const coveredAfter = (S, x, scope, d) => S.fixtures.filter((g) => !g.s && (g.h === x || g.a === x) && CD.covers(scope, CD.compOf(g)) && fday(S, g) > d).sort((a, b) => fday(S, a) - fday(S, b));
/** One club's cards in a match (f, day d) on its men's books; a ban keeps the man out of the club's next covered
 * matches already made (what is left of it lapses, E). */
function bookOthers(D, c, x, f, d, cards) {
  if (!trackSet(c).has(x) || !c.season) return;
  const A = absOf(c), S = c.season;
  if (A.yi !== c.idx || !A.y) Object.assign(A, { yi: c.idx, y: {} });
  const R = rulesFor(c, f), Y = (A.y[x] ??= {});
  let mno = null;
  for (const [kind, ids] of [['y', cards.y], ['2y', cards.y2], ['r', cards.r]]) for (const id of ids ?? []) {
    mno ??= lgNo(S, x, f);
    const b = CD.book(R, (Y[id] ??= {}), kind, mno);
    if (!b) continue;
    CARDS.log?.push({ club: x, comp: R.comp, n: b.n, why: kind });
    const w = kind === 'y' ? `y${b.count}` : kind;
    for (const g of coveredAfter(S, x, b.scope, d).slice(0, b.n)) { const y = fday(S, g); absAdd(D, c, x, [Number(id), y, y + 1, 'red', w], d); }
  }
}
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];
const ordw = (n) => ORD[n] ?? ordinal(n);
/** "Saturday's match at Wolves" (within a week) or "the match at Wolves on Sat 14 Mar". */
function matchWords(c, f, from) {
  const d = fday(c.season, f), home = f.h === c.club, opp = home ? f.a : f.h;
  return d - from <= 6 ? `${weekday(d)}'s match ${home ? 'with' : 'at'} ${opp}` : `the match ${home ? 'with' : 'at'} ${opp} on ${dateText(d)}`;
}
/** His men's cards in his match nf: first the bans it served, then this match's cards on their books, each ban in the
 * news with the match it costs. */
function hisCards(D, c, nf, cards) {
  for (const ps of Object.values(c.players)) { const b = banOf(ps, nf.f); if (b && --b.n <= 0) ps.ban.splice(ps.ban.indexOf(b), 1); }
  if (!cards) return;
  const S = c.season, R = rulesFor(c, nf.f);
  let mno = null;
  for (const [kind, ids] of [['y', cards.y], ['2y', cards.y2], ['r', cards.r]]) for (const id of ids ?? []) {
    const ps = c.players[id];
    if (!ps) continue;
    mno ??= lgNo(S, c.club, nf.f);
    const b = CD.book(R, (ps.bk ??= {}), kind, mno);
    if (!b) continue;
    (ps.ban ??= []).push({ n: b.n, scope: b.scope, why: kind, from: nf.day });
    CARDS.log?.push({ club: c.club, comp: R.comp, n: b.n, why: kind, id: Number(id) });
    const p = who(D, id), next = coveredAfter(S, c.club, b.scope, nf.day), where = CD.compName(S, b.scope);
    const miss = next.length ? `${b.n > 1 ? `the next ${b.n} matches in ${where}, the first ` : ''}${matchWords(c, next[0], nf.day)}` : `his next ${b.n > 1 ? `${b.n} matches` : 'match'} in ${where}`;
    const head = kind === 'y' ? `${p.name}'s ${ordw(b.count)} yellow card in ${CD.compName(S, R.comp)} this season` : kind === '2y' ? `${p.name} was sent off for a second yellow card` : `${p.name} was sent off`;
    event(c, `${head}: he misses ${miss}.`, `${kind === 'y' ? `The rules of ${CD.compName(S, R.comp)} ban a man at this count.` : `A ${kind === '2y' ? 'second yellow' : 'straight red'} card's ban: ${plural(b.n, 'match', 'matches')}.`} The team sheet marks him, and your assistant fills his place if you leave him in.`, nf.day);
  }
}
/** A club's men out on a day, the eleven's first, best first: [{id, k, w, until, xi}]. */
export function missingOf(D, c, x, d) {
  const out = outMap(c, x, d), xi = new Set(xiIds(D, clubTeam(D, c, x)).map(Number)), here = new Set(menOf(D, c, x).map((y) => y.id));
  return [...out.values()].filter((r) => here.has(r[0])).map(([id, , until, k, w]) => ({ id, k, w, until, xi: xi.has(id) }))
    .sort((a, b) => b.xi - a.xi || levelOf(D, c, b.id) - levelOf(D, c, a.id));
}
/** Why a man is out, in words, as of day d. */
const whyOut = (m, d) => (m.k === 'nt' ? `with ${m.w}` : m.k === 'red' ? 'suspended' : `${KINDS[m.k]?.name ?? 'injured'}, out ${backIn(m.until - d)}`);
/** "Salah (hamstring strain, out 2-3 weeks), Konaté (with France), Jones (suspended)": null when nobody is out. */
export function missingText(D, c, x, d) {
  const ms = missingOf(D, c, x, d);
  if (!ms.length) return null;
  const nm = namer(D, ms.map((m) => m.id));
  return ms.map((m) => `${nm(m.id)} (${whyOut(m, d)})`).join(', ');
}
/** The news when one of the three best men of his next opponent's usual eleven goes out for that match. */
function absNews(D, c, x, r, day) {
  if (!D || c.phase === 'sacked' || !c.club) return;
  const nf = nextFixture(c);
  if (!nf || nf.opp !== x || nf.f?.s || !(r[1] <= nf.day && nf.day < r[2])) return;
  const xi = xiIds(D, clubTeam(D, c, x)).map(Number);
  if (!xi.sort((a, b) => levelOf(D, c, b) - levelOf(D, c, a)).slice(0, 3).includes(r[0])) return;
  const p = who(D, r[0]), K = KINDS[r[3]];
  const text = r[3] === 'nt' ? `${x} will be without ${p.name} against you: he is away with ${r[4]}.`
    : r[3] === 'red' ? `${p.name} is banned for ${x}'s match with you: ${/^y/.test(r[4]) ? `his ${ordw(Number(r[4].slice(1)))} yellow card` : r[4] === '2y' ? 'sent off for a second yellow' : 'he was sent off'}.`
    : `${x} lose ${p.name} for your match: ${/^[aeiou]/.test(K.name) ? 'an' : 'a'} ${K.name}, out ${backIn(r[2] - r[1])}.`;
  event(c, text, 'He is one of the three best men in their usual eleven. Their manager picks the best eleven from the men he has.', day);
}
const CAMP = 28;
/** What the coach's plan would do by kick-off: freshness per man and the eleven's familiarity, without doing it. */
export function forecast(D, c, key = c.template) {
  const nf = nextFixture(c), ko = nf ? nf.day * 24 + nf.hour : c.now;
  const players = c.phase === 'plan' && nf ? structuredClone(c.players) : c.players;
  if (players !== c.players) { const T = TEMPLATES[key] ?? TEMPLATES.balanced; runDays(c, nf, T, perSession(D, c, T, nf.day - c.day), new Set(c.rest.map(String)), players); }
  return { ko, fresh: Object.fromEntries(Object.entries(players).map(([id, ps]) => [id, freshAt(ps, ko)])), fam: teamFam(D, c, players), players };
}
/** What a week type would do before the next match, for the plan screen: drill minutes, a starter's running in
 * training (a match's high-speed running = 1), the sharpness his sessions add (in Balanced sessions), his hours of
 * exposure to injury in training weighted by how hard each session runs, and the outfield eleven's legs at kick-off. */
export function weekEffect(D, c, key) {
  const nf = nextFixture(c);
  if (!nf || c.phase !== 'plan') return null;
  const T = TEMPLATES[key] ?? TEMPLATES.balanced, g = nf.day - c.day, days = daysOf(g, T), f = forecast(D, c, key);
  const out = xiIds(D, c.team).filter((id) => f.players[id] && !f.players[id].inj && !f.players[id].gk);
  return {
    drill: days.some(drills) ? T.share * pool(g) : 0,
    run: days.reduce((s, k) => s + (k === 'rec' ? 0 : dayLoad(k, T) ?? 0), 0),
    sharp: days.filter((k) => k !== 'rec' && k !== 'off').length * T.sharp,
    expo: days.reduce((s, k) => s + (HOURS[k] ?? 0) * (T.x[k] ?? 1), 0),
    legs: out.length ? mean(out.map((id) => f.fresh[id])) : null,
  };
}
/** The days to the next match: sessions, recovery, learning and forgetting for every man; then it is match day. */
export function train(D, c) {
  let nf = nextFixture(c);
  if (!nf || c.phase !== 'plan') return false;
  // a stage or a draw still to come before it may bring an earlier match (the Clausura after a cup round months
  // away): the other matches up to it first, so the week ends at whichever comes first
  if (SE.pending(c.season, nf.day * 24 + nf.hour)) { SE.settle(c.season, c.club, ctxOf(D, c), nf.day * 24 + nf.hour); nf = nextFixture(c); }
  const T = TEMPLATES[c.template] ?? TEMPLATES.balanced, g = nf.day - c.day, per = perSession(D, c, T, g), rest = new Set(c.rest.map(String));
  const before = teamFam(D, c), sharp = sharpNow(c);
  runDays(c, nf, T, per, rest, c.players, D);
  c.day = nf.day;
  c.now = nf.day * 24 + nf.hour;
  // the other matches of the days before his, so his opponent fields the men its last match left it (v1.1 row 13)
  SE.settle(c.season, c.club, ctxOf(D, c), nf.day * 24);
  const days = daysOf(g, T), hard = days.filter((s) => s === 'tension' || s === 'duration').length, on = per.map((m, k) => [m * days.filter(drills).length, k]).filter(([m]) => m >= 1);
  event(c, `${T.name} training done${on.length ? `: ${on.map(([m, k]) => `${Math.round(m)} minutes on ${PRINCIPLES[k].name}`).join(', ')}` : ', no time for drills'}.`,
    `${g - 1 <= 0 ? 'No training day between the matches.' : hard ? `${hard} hard day${hard > 1 ? 's' : ''} in ${g} days between matches.` : `Only ${g} days between matches, so no hard day.`}${g >= CAMP ? ' The break ended with a camp and friendlies, so everyone is match sharp again.' : ''}${rest.size ? ` Rested: ${names(D, [...rest])}.` : ''}`);
  gradeEvents(D, c, before, (k) => `${Math.round(on.find(([, x]) => x === k)?.[0] ?? 0)} minutes of drills on it ${g > 7 ? 'over the break' : 'this week'}${c.template === 'tactical' ? ', in a Tactical week' : ''}.`);
  sharpEvents(D, c, sharp);
  c.rest = [];
  c.phase = 'matchday';
  return true;
}
const SHARP_VERB = [null, ['needs a game', 'need a game'], ['is lacking match rhythm', 'are lacking match rhythm'], ['is rusty', 'are rusty']];
const sharpNow = (c) => Object.fromEntries(Object.entries(c.players).map(([id, ps]) => [id, sharpIdx(ps.sharp)]));
function gradeEvents(D, c, before, why) {
  const after = teamFam(D, c);
  after.forEach((m, k) => {
    const a = grade(before[k]), b = grade(m);
    if (a !== b) event(c, `Your eleven ${b < a ? 'moved up' : 'slipped'} to ${b} on ${PRINCIPLES[k].name}: ${GRADE[b]}.`, b < a ? why(k) : 'Unused for more than two weeks: a principle fades back toward where it started.');
  });
}
function sharpEvents(D, c, before) {
  const worse = [], better = [];
  for (const [id, ps] of Object.entries(c.players)) { const a = before[id], b = sharpIdx(ps.sharp); if (b > a) worse.push([id, b]); else if (b < a) better.push([id, b]); }
  // the injured are left out (the injury list has them), and men outside the matchday squad are counted, not named:
  // the coach wants to know when one he picks is short of a game (5 Dec QA: "Batz needs a game" while injured, and a
  // reserves' line of 19 names)
  const fit = Object.values(c.players).filter((ps) => !ps.inj).length, sq = new Set([...xiIds(D, c.team), ...c.team.bench].map(String));
  for (const lvl of [1, 2, 3]) {
    const ids = worse.filter(([id, b]) => b === lvl && !c.players[id].inj).map(([id]) => id), all = ids.length > 3 && ids.length === fit;
    const mine = ids.filter((id) => sq.has(String(id))), rest = ids.length - mine.length;
    const why = 'No match minutes for a week or more: sharpness drops about 15% a week. Match minutes bring it back; training alone only slows the drop.';
    const say = (list, who) => list.length && event(c, `${who ?? names(D, list)} ${SHARP_VERB[lvl][list.length > 1 ? 1 : 0]}.`, why);
    if (all) event(c, `The whole squad ${SHARP_VERB[lvl][0]}.`, why);
    else if (rest > 3) { say(mine); say(ids.filter((id) => !sq.has(String(id))), `${rest} men outside your matchday squad`); } else say(ids);
  }
  const up = better.filter(([, b]) => b === 0).map(([id]) => id);
  if (up.length) event(c, `${names(D, up)} ${up.length > 1 ? 'are' : 'is'} sharp again.`, 'Match minutes brought their sharpness back.');
}

// ---------- the match ----------
// confidence: emax + 0.01 x conf (E, research 4.5: sized so it explains a few percent of performance, r = .14 in team sports)
const emax = (ps) => Math.min(0.9, Math.max(0.7, 0.8 + 0.01 * (ps.conf ?? 0) /* + 0.02 x chemistry (stage 3) */));
/** What toSetup reads for the coach's men (team.cond): condition at kick-off, what they know of each principle, as much
 * of it as they buy (trust), and how sure they decide (confidence). */
export function condMap(D, c) {
  const nf = nextFixture(c), t = nf ? nf.day * 24 + nf.hour : c.now;
  return Object.fromEntries(Object.entries(c.players).map(([id, ps]) => [id, { phys: physOf(ps, t), speed: speedOf(ps), mastery: ps.fam.map((m) => Math.round(m * buy(ps) * 1000) / 1000), emax: emax(ps), dev: ccDev(D, c, nf, c.club, id) }]));
}
/** A continental match between clubs of two associations: the association's offset reaches the engine as a scale on the
 * club's men's abilities (ccFor ccSide k, his decision of 6 Dec: both sides, as ccdata.js estSide scales an estimated
 * side). 1 for any other match. */
function ccK(c, nf, club) {
  const U = nf?.cc ? c.season?.cc?.find((x) => x.key === nf.cc) : null;
  if (!U) return 1;
  const a = U.lg[c.club], b = U.lg[nf.opp];
  return a && b && a === b ? 1 : U.k[club] ?? 1;
}
function ccDev(D, c, nf, club, id) {
  const dev = devFor(D, c, id), k = ccK(c, nf, club);
  return k === 1 ? dev : (dev ?? who(D, id).a.map(() => 1)).map((x) => x * k);
}
/** A club's last played match's slot ({day, hour}), or null. */
function lastMatch(S, club) {
  let best = null;
  for (const f of S.fixtures) if (f.s && (f.h === club || f.a === club)) { const R = S.rounds[f.r]; if (!best || R.day * 24 + R.hour > best.day * 24 + best.hour) best = R; }
  return best;
}
/** The opponent gets a fair standard: their men played the round before and had a Balanced week since, fully sharp
 * and fit, and know the default amount of each principle. */
export function oppCond(D, c, team) {
  const nf = nextFixture(c);
  if (!nf) return {};
  const last = lastMatch(c.season, nf.opp), prev = last && nf.day - last.day <= 14 && last.day < nf.day ? last : null, from = prev ? prev.day : nf.day - 7;
  const ps = { d: 0, at: from * 24, sharp: 1, fit: 1, fam: [0, 0, 0, 0, 0, 0], m0: [0, 0, 0, 0, 0, 0], used: Array(6).fill(nf.day), last: from, idle: 0, lm: prev ? 90 : 0 };
  if (prev) addLoad(ps, prev.day * 24 + prev.hour + 2, 0.15);
  const g = nf.day - from, slots = slotsFor(g);
  for (let i = 1; i < g; i++) dayStep(ps, from + i, slots[i - 1], TEMPLATES.balanced, [0, 0, 0, 0, 0, 0], false);
  const phys = freshAt(ps, nf.day * 24 + nf.hour);
  return Object.fromEntries([...Object.values(team.slots), ...team.bench].filter(Boolean).map((id) => [id, { phys, dev: ccDev(D, c, nf, nf.opp, id) }]));
}
/** What a man did in an engine match, for his rating (all E: a rough count, not a measured rating model). */
const ACT = { goal: 1, shot: 0.12, 'pass complete': 0.01, interception: 0.06, 'tackle won': 0.06, 'tackle lost': -0.04, 'loose ball won': 0.03, 'bad touch': -0.04, save: 0.15, block: 0.06, clearance: 0.02, 'own goal': -0.8, foul: -0.05, 'yellow card': -0.2, 'red card': -1 };
/** Minutes, goals and what each man did (acts, for his rating) for one side of an engine match. A substitution (bench man e[6] - 100) or a red card
 * (meta.sent_off) ends a man's time; minutes are scaled so the whole match is 90. */
export function minutesFrom(meta, setup, mine) {
  const sub = meta.kinds.indexOf('substitution'), goal = meta.kinds.indexOf('goal'), end = meta.ticks, minutes = {}, goals = {}, acts = {}, W = meta.kinds.map((k) => ACT[k] ?? 0);
  for (let k = 0; k < 11; k++) {
    const i = mine * 11 + k, stints = [];
    let man = setup.players[k], from = 0;
    for (const e of meta.events) if (e[1] === sub && e[2] === i && e[6] >= 100 && setup.bench[e[6] - 100]) { stints.push([man, from, e[0]]); man = setup.bench[e[6] - 100]; from = e[0]; }
    stints.push([man, from, end]);
    const red = meta.sent_off.find(([, a]) => a === i);
    if (red) for (const s of stints) s[2] = Math.max(s[1], Math.min(s[2], red[0]));
    for (const [p, a, b] of stints) minutes[p.id] = (minutes[p.id] || 0) + ((b - a) * 90) / end;
    for (const e of meta.events) {
      if (e[2] !== i || !W[e[1]]) continue;
      const s = stints.find(([, a, b]) => e[0] >= a && e[0] <= b);
      if (!s) continue;
      if (e[1] === goal) goals[s[0].id] = (goals[s[0].id] || 0) + 1;
      acts[s[0].id] = (acts[s[0].id] || 0) + W[e[1]];
    }
  }
  for (const id of Object.keys(minutes)) minutes[id] = Math.round(minutes[id]);
  for (const id of Object.keys(minutes)) acts[id] = Math.round((acts[id] || 0) * 1000) / 1000;
  return { minutes, goals, acts };
}
/** Poisson goals from club strength, with a home edge of about .28 goals (research 4.3); m: cup.js GOALS, the European
 * scale unless a league's own is given. */
function poisson(c, lam) { const L = Math.exp(-lam); let k = 0, p = rand(c); while (p > L) { k++; p *= rand(c); } return k; }
function scoreOf(c, sh, sa, neutral = false, edge = 0.1, m = K.GOALS.europe) { const e = neutral ? 0 : edge; return [poisson(c, m.base * Math.exp(m.k * (sh - sa) + e)), poisson(c, m.base * Math.exp(m.k * (sa - sh) - e))]; }
const ownStrength = (D, c, t = c.team) => (xiNow(D, c, t) - c.season.lv[0]) / c.season.lv[1];
/** After the coach's match: minutes, freshness, sharpness and familiarity for each man, the rest of the round from
 * club strength, the table, and what changed in words. Applying the same match twice does nothing. */
/** injured: the eleven's injuries rolled before kick-off that happened (injuryPlan); rolled: the men whose time those
 * dice covered. Everyone else who played gets his dice after the match on his minutes. sent: his opponent's men sent
 * off (sentOff), banned for their club's next match. cards: his men's cards, ocards: his opponent's ({y, y2, r},
 * cardsOf or rates), each booked under the competition's rules (v1.1 row 15); without ocards, sent as before. */
export function applyMatch(D, c, { score, minutes: min0 = {}, goals = {}, acts = null, injured = [], rolled = [], team = null, sent = [], cards = null, ocards = null }) {
  const nf = nextFixture(c);
  if (!nf || c.phase !== 'matchday' || nf.f.s) return false;
  const S = c.season, ctx = ctxOf(D, c);
  // the other matches before kick-off first, so the table and the draw stand as they would
  SE.settle(S, c.club, ctx, nf.day * 24 + nf.hour);
  const before = teamFam(D, c), sharp = sharpNow(c), live = weights(c.team).map((w) => w > 0);
  const fit = new Set(Object.entries(c.players).filter(([, ps]) => !outOn(ps, nf.day) && !banOf(ps, nf.f)).map(([id]) => id)); // who could play: for trust
  const minutes = { ...min0 };
  nf.f.s = score;
  // a tie level after its last 90 minutes: extra time from club strength (cup.js, E), then a shootout from the men on
  // the pitch and their keeper against the opponent's eleven (cup.js, fitted to published kicks)
  let lvl = SE.levelAfter(S, nf.f), extra = 0, kicks = null;
  const cu = nf.f.cc ? S.cc?.find((x) => x.key === nf.f.cc) : null, sd0 = cu ? EU.sd : S.lv[1];
  const mine0 = (cu ? cu.str[c.club] ?? 0 : ownStrength(D, c, team ?? c.team)) + absShift(D, c, c.club, nf.day, sd0), them = ((cu ? cu.str : S.str)[nf.opp] ?? 0) + absShift(D, c, nf.opp, nf.day, sd0); // team: the sheet simMatch played (its gaps filled)
  if (lvl === 'et') {
    const gx = cu ? K.GOALS.europe : K.GOALS.league; // a continental cup's strengths are on the Elo scale
    nf.f.et = nf.home ? K.extraTime((l) => poisson(c, l), mine0, them, gx) : K.extraTime((l) => poisson(c, l), them, mine0, gx);
    extra = 30;
    for (const id of onPitch(D, c, minutes)) minutes[id] += 30;
    lvl = SE.levelAfter(S, nf.f);
  }
  if (lvl === 'pens') {
    const mine = sideOf(D, c, c.club, onPitch(D, c, minutes)), opp = sideOf(D, c, nf.opp);
    const r = nf.home ? K.shootout(() => rand(c), mine.men, opp.men, mine.keeper, opp.keeper) : K.shootout(() => rand(c), opp.men, mine.men, opp.keeper, mine.keeper);
    nf.f.pen = r.pen;
    kicks = r.kicks.map((k) => ({ ...k, ours: (k.side === 0) === nf.home }));
  }
  const t = nf.day * 24 + nf.hour + 2 + (extra ? 1 : 0);
  together(c, minutes, xiIds(D, c.team), 90 + extra);
  for (const [id, ps] of Object.entries(c.players)) {
    const min = Math.round(minutes[id] || 0);
    if (away(ps, nf.day)) continue; // his minutes today were for his country (dutyDay)
    ps.lm = min;
    ps.goals += goals[id] || 0;
    if (!min) continue;
    const x = (min / 90) * (ps.gk ? GK_LOAD : 1);
    addLoad(ps, t, 0.15 * x);
    ps.pend += x;
    if (min >= 45) ps.hd.push(nf.day);
    ps.slow = ps.slow.map((s) => (s.n ? { ...s, n: s.n - 1 } : s)).filter((s) => s.n !== 0);
    ps.sharp = Math.min(1, ps.sharp + (0.12 * min) / 90);
    Object.assign(ps, { last: nf.day, idle: 0, min: ps.min + min, apps: ps.apps + 1 });
    if (ps.deb) { ps.deb = false; (c.debuts ??= []).push(id); }
    // a principle is live for about a tenth of a match (E); match minutes need no drill discount
    live.forEach((on, k) => { if (on) { learn(ps, k, (0.1 * min) / 60); ps.used[k] = nf.day; } });
  }
  for (const x of injured) {
    const ps = c.players[x.id];
    if (ps && !ps.inj) injure(D, c, x.id, ps, nf.day, x, `${x.off === false ? `hurt in the ${ordinal(x.min)} minute and played on, no changes left,` : `went off in the ${ordinal(x.min)} minute`} ${nf.home ? 'at home to' : 'away at'} ${nf.opp}`, x.causes ?? []);
  }
  postMatchRolls(D, c, nf, minutes, new Set(rolled.map(Number)));
  oppAfter(D, c, nf, sent, ocards);
  c.settle += 0.22 * (planFam(D, c) - c.settle);
  c.now = t;
  c.live = null;
  // the rest of the round, the ties it settles, the next draw
  advance(D, c);
  const [x, y] = nf.home ? score : [score[1], score[0]], tb = table(c), pos = tb.findIndex((r) => r.club === c.club) + 1, me = tb[pos - 1];
  const scorers = Object.entries(goals).filter(([id]) => c.players[id]).map(([id, n]) => `${surname(who(D, id).name)}${n > 1 ? ` ${n}` : ''}`);
  const where = nf.neutral ? 'against' : nf.home ? 'at home to' : 'away at', league = nf.f.tie == null && !nf.f.eu && !nf.f.cc;
  const flipT = (v) => (v && !nf.home ? [v[1], v[0]] : v), et = flipT(nf.f.et), pen = flipT(nf.f.pen);
  const fin = et ? [x + et[0], y + et[1]] : [x, y];
  const res = fin[0] > fin[1] || (pen && pen[0] > pen[1]) ? 'Won' : fin[0] < fin[1] || (pen && pen[0] < pen[1]) ? 'Lost' : 'Drew';
  const score90 = et ? `${fin[0]}-${fin[1]} after extra time (${x}-${y} at 90 minutes)` : `${x}-${y}`;
  event(c, `${res} ${pen ? `${pen[0]}-${pen[1]} on penalties, ${score90}, ` : `${score90} `}${where} ${nf.opp}${league ? '' : ` (${nf.what})`}.`,
    `${scorers.length ? `Scorers: ${scorers.join(', ')}. ` : ''}${kicks ? `${shootWords(D, kicks)} ` : ''}${league ? `${ordinal(pos)} of ${tb.length} with ${me.pts} point${me.pts === 1 ? '' : 's'} from ${me.p} match${me.p === 1 ? '' : 'es'}.` : nf.f.eu && nf.f.tie == null ? euPhaseWords(c) : nf.f.cc && (nf.f.tie == null || S.ties[nf.f.tie].p1) ? ccTableWords(c, nf.f) : tieWords(D, c, nf)}`);
  for (const id of (c.debuts ?? []).filter((id) => minutes[id] > 0 && !c.players[id].dbd)) {
    c.players[id].dbd = nf.day;
    const p = who(D, id);
    event(c, `${p.name} makes his league debut, at ${ageOf(c, p) ?? 'an age the records do not give'}.`, `${Math.round(minutes[id])} minutes ${nf.home ? 'at home to' : 'away at'} ${nf.opp}.${p.made && p.club === c.club ? ' He came up from your academy.' : ''}`);
  }
  hisCards(D, c, nf, cards);
  gradeEvents(D, c, before, () => 'Match minutes teach it too: a principle is live for about a tenth of a match.');
  sharpEvents(D, c, sharp);
  const next = nextFixture(c);
  minds(D, c, nf, { minutes, acts, us: fin[0], them: fin[1], fit, played: me.p });
  // the board judge the league: a cup or play-off match makes news but not the points a match they read
  if (league) boardAfter(D, c, nf, { us: x, them: y, pos, n: tb.length, played: me.p, last: !leagueLeft(c) });
  if (c.phase === 'sacked') return true;
  if (!next) return endSeason(D, c), true;
  c.phase = 'plan';
  windowTick(D, c, nf.day, next);
  const g = next.day - nf.day, played = Object.entries(minutes).filter(([id, m]) => m >= 60 && c.players[id]).map(([id]) => id);
  if (g <= 4 && played.length) event(c, `Short turnaround: ${g} days to ${weekday(next.day)}'s match against ${next.opp}.`, `${played.length} men played an hour or more and are at about ${freshShown(freshAt(c.players[played[0]], c.now)).pct}% now. A full match still leaves about 3% ${g >= 3 ? 'three days later' : `${plural(g, 'day')} later, and more`}: rest some from training, or rotate.`);
  return true;
}
/** The men on the pitch at the end: subs who came on, and starters still on (a starter with fewer minutes than a sub's
 * arrival went off; the ones with the fewest minutes go first, so eleven are left). */
function onPitch(D, c, minutes) {
  const xi = new Set(xiIds(D, c.team).map(String)), on = Object.entries(minutes).filter(([id, m]) => m > 0 && c.players[id]);
  const subs = on.filter(([id]) => !xi.has(id)).map(([id]) => id), st = on.filter(([id]) => xi.has(id)).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  return [...subs, ...st].slice(0, 11);
}
/** Career minutes together (the chemistry the engine reads, team.js): each pair of the coach's men who were on the
 * pitch at once, a starter from the kick-off, a sub to the end. */
function together(c, minutes, xi, T = 90) {
  const st = new Set(xi.map(String)), on = Object.entries(minutes).filter(([id, m]) => m > 0 && c.players[id]);
  c.chem ??= {};
  for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
    const [a, ma] = on[i], [b, mb] = on[j], o = st.has(a) === st.has(b) ? Math.min(ma, mb) : Math.max(0, ma + mb - T);
    if (o > 0) { const k = Number(a) < Number(b) ? `${a}|${b}` : `${b}|${a}`; c.chem[k] = Math.round((c.chem[k] ?? 0) + o); }
  }
}
/** A pair's time together in minutes: 2025/26's starts (76 minutes each, decision 8) plus the career's; a man new to the
 * club has none from before; a pair the lineups cannot tell starts as the engine's typical pair (CHEM_MID .34, about
 * 623 minutes, crates/sim/src/setup.rs). */
export function minutesTogether(D, c, a, b) {
  const p = who(D, a), q = who(D, b), k = Number(a) < Number(b) ? `${a}|${b}` : `${b}|${a}`, m = c.chem?.[k] ?? 0;
  if (!p || !q) return m;
  const s = D.starts(p, q);
  return s != null ? s * 76 + m : p.club !== q.club ? m : 623 + m;
}
export const chemOf = (mins) => 1 - Math.exp(-mins / 1500);
const LINK = (v) => (v >= 0.7 ? 'know each other well' : v >= 0.4 ? 'used to each other' : 'still learning each other');
/** A man's three closest links in the squad, in words (no team bar: the engine plays each pair as it stands). */
export function linksOf(D, c, id) {
  return Object.keys(c.players).filter((x) => x !== String(id)).map((x) => ({ id: x, v: chemOf(minutesTogether(D, c, id, x)) }))
    .sort((a, b) => b.v - a.v).slice(0, 3).map((l) => ({ ...l, name: who(D, l.id)?.name ?? '', words: LINK(l.v) }));
}
/** The shootout in words: who missed, and who won it. */
function shootWords(D, kicks) {
  const miss = kicks.filter((k) => !k.scored), ours = miss.filter((k) => k.ours).map((k) => `${surname(k.name)} (${k.saved ? 'saved' : 'missed'})`), theirs = miss.filter((k) => !k.ours).length;
  return `Shootout: ${ours.length ? `${ours.join(', ')} for you` : 'every kick of yours in'}; ${theirs ? plural(theirs, 'kick') : 'none'} of theirs failed.`;
}
/** His place in a continental table after a match there: his group's, region's or Leagues Cup league's. */
function ccTableWords(c, f) {
  const S = c.season, U = S.cc.find((x) => x.key === f.cc), st = U.stages[f.k];
  if (st.key === 'p1') { const rows = CC.lcRows(S, U, U.lg[c.club]), i = rows.findIndex((r) => r.club === c.club), r = rows[i]; return `${ordinal(i + 1)} of ${rows.length} ${U.lg[c.club]} clubs in phase one with ${plural(r.pts, 'point')}; the top four go on.`; }
  const gi = st.groups.findIndex((g) => g.includes(c.club)), rows = CC.groupRows(S, U, st, gi), i = rows.findIndex((r) => r.club === c.club), r = rows[i];
  const where = st.key === 'groups' ? `group ${CC.LETTERS[gi]}` : `the ${gi ? 'East' : 'West'}`, left = st.fx.map((k) => S.fixtures[k]).filter((x) => !x.s && (x.h === c.club || x.a === c.club)).length;
  return `${cap(ordinal(i + 1))} in ${where} with ${plural(r?.pts ?? 0, 'point')}${left ? `, ${plural(left, 'match', 'matches')} left` : ''}.`;
}
/** Where a tie stands after the coach's match: through, out, or the second leg to come. */
function tieWords(D, c, nf) {
  const S = c.season, T = S.ties[nf.f.tie], U = T.cc ? S.cc.find((x) => x.key === T.cc) : null;
  if (U) {
    if (!T.w) { const f2 = S.fixtures[T.fx.at(-1)]; return `First leg. The second, ${f2.h === c.club ? 'at home' : 'away'}, is on ${dateText(S.rounds[f2.r].day)}.`; }
    const how = T.how ? ` ${T.how}` : '', agg = T.fx.length > 1 ? ` (${T.hi === c.club ? T.agg.join('-') : [...T.agg].reverse().join('-')} on aggregate)` : '', key = U.stages[T.k].key;
    if (key === 'third') return T.w === c.club ? `Third place in the ${U.name}${how}.` : `Fourth in the ${U.name}${how}.`;
    if (T.w !== c.club) return `Out of the ${U.name}${how}${agg}.`;
    const nx = U.stages.slice(T.k + 1).find((x) => x.key !== 'third');
    return nx ? `Through to the ${CC_STAGE[nx.key]}${how}${agg}.` : `You win the ${U.name}${how}${agg}!`;
  }
  const cupName = nf.cup ? S.cup.name : T.eu ? S.eu.name : S.stages[T.st].name;
  if (!T.w) { const f2 = S.fixtures[T.fx.at(-1)]; return `First leg. The second, ${f2.h === c.club ? 'at home' : 'away'}, is on ${dateText(S.rounds[f2.r].day)}.`; }
  const how = T.how ? ` ${T.how}` : '', agg = T.fx.length > 1 ? ` (${T.hi === c.club ? T.agg.join('-') : [...T.agg].reverse().join('-')} on aggregate)` : '';
  if (T.st != null && S.stages[T.st].kind === 'po') return T.w === c.club ? `You stay up${how}${agg}.` : `In the real league that sends you down${agg}; the game has no second tiers yet, so you stay up.`;
  const rounds = nf.cup ? S.cup.rounds.map((r) => r.name) : T.eu ? SE.EU_ROUNDS : S.stages[T.st].rounds, k = nf.cup ? T.cup : T.k, last = k === rounds.length - 1;
  if (T.w !== c.club) return `Out of the ${cupName}${how}${agg}.`;
  return last ? `You win the ${cupName}${how}${agg}!` : `Through to the ${String(rounds[k + 1]).toLowerCase()}${how}${agg}.`;
}
/** League matches still to come for the coach this season (a stage not drawn yet counts). */
const leagueLeft = (c) => { const S = c.season; return S.stages.some((st) => TABLE_KINDS.has(st.kind) && !st.made) || S.fixtures.some((f) => !f.s && f.tie == null && f.cup == null && !f.eu && !f.cc && (f.h === c.club || f.a === c.club)); };
/** The coach's own match from club strength, with the eleven on the sheet playing 90 minutes, the assistant filling in
 * for the men who cannot play, and the strength that eleven's (fast-forward and checks). */
export function simMatch(D, c) {
  if (c.phase === 'plan') train(D, c);
  const nf = nextFixture(c);
  if (!nf || c.phase !== 'matchday') return false;
  // the assistant fills in for the injured on this match's sheet only, and says so; the coach's own sheet stays
  const t = structuredClone(c.team), swaps = fillGaps(D, c, t);
  const gone = unfit(D, c), who3 = [gone.some((g) => !g.away && !g.ban) && 'injured', gone.some((g) => g.away) && 'men away with their countries', gone.some((g) => g.ban) && 'suspended'].filter(Boolean);
  if (swaps.length) event(c, `Your assistant filled in for the ${who3.length > 1 ? `${who3.slice(0, -1).join(', ')} and the ${who3.at(-1)}` : who3[0] ?? 'injured'}: ${swapText(D, swaps)}.`, 'For this match only: your own team sheet is as you left it.');
  // a European match on the European scale (EU)
  // a continental match on the cups' scale: his eleven now with his league's offset (ccFor ccSide), the opponent's from the plan
  const U = nf.cc ? c.season.cc?.find((x) => x.key === nf.cc) : null, kk = U ? ccK(c, nf, c.club) : 1;
  const eu = nf.eu, me = U ? (xiNow(D, c, t) * kk - c.season.lv[0]) / EU.sd : eu ? (xiNow(D, c, t) - c.season.lv[0]) / EU.sd : ownStrength(D, c, t), o = (U ? U.str : eu ? c.season.eu.str : c.season.str)[nf.opp] ?? 0, xi = xiIds(D, t), minutes = Object.fromEntries(xi.map((id) => [id, 90]));
  const inj = matchInjuries(D, c, xi), setup = { players: xi.map((id) => ({ id, role: who(D, id).role === 'GK' ? 'GK' : 'X' })), bench: t.bench.filter(Boolean).map((id) => ({ id, role: who(D, id).role === 'GK' ? 'GK' : 'X' })) }, used = new Set(), L = labels(D, t.formation);
  // as the engine would: the best unused bench man comes on at the injured man's minute, five changes at most
  const placeOf = Object.fromEntries(Object.entries(t.slots).filter(([, id]) => id).map(([l, id]) => [id, l]));
  for (const x of [...inj].sort((a, b) => a.min - b.min)) {
    minutes[x.id] = x.min;
    const b = used.size < 5 ? benchFor(D, setup, x.slot, L[x.slot], used, (id) => levelOf(D, c, id)) : -1;
    if (b >= 0) { used.add(b); minutes[setup.bench[b].id] = 90 - x.min; placeOf[setup.bench[b].id] = x.slot; } else minutes[x.id] = 90;
    x.off = b >= 0;
  }
  // both elevens as fielded today: his from the men he has, theirs too (absShift, v1.1 row 13)
  const sd = U || eu ? EU.sd : c.season.lv[1], me1 = me + absShift(D, c, c.club, nf.day, sd), o1 = o + absShift(D, c, nf.opp, nf.day, sd);
  const gm = eu || U ? K.GOALS.europe : K.GOALS.league, edge = U ? U.edge : eu ? EU.edge : 0.1;
  const score = nf.home ? scoreOf(c, me1, o1, nf.neutral, edge, gm) : scoreOf(c, o1, me1, nf.neutral, edge, gm);
  const goals = quickScorers(D, c, placeOf, minutes, score[nf.home ? 0 : 1], `scorer:${c.club}:${c.idx}:${nf.day}`);
  // the cards from rates (cards.js): his men on their minutes and places, the opponent's eleven as fielded (oppAfter)
  const cards = rollCards(c, t, minutes, c.league, `cdm:${c.club}:${nf.day}`, Object.fromEntries(Object.entries(placeOf).map(([id, l]) => [id, typeof l === 'number' ? L[l] : l])));
  return applyMatch(D, c, { score, minutes, goals, injured: inj, rolled: xi, team: t, cards, ocards: 'rates' });
}
/** A place's scoring: a man's goals a 90 there and the place's usual finishing (P: the Premier League's 2026/27 rounds
 * 1-11 from FPL, our men by their usual place, 306 goals; E: AM and wide midfielders counted as wide men). */
const SCORING = { ST: [0.383, 0.72], W: [0.194, 0.62], CM: [0.167, 0.52], DM: [0.071, 0.44], FB: [0.047, 0.39], CB: [0.036, 0.33] };
const scoringOf = (l) => SCORING[/GK/.test(l) ? '' : /CB$/.test(l) ? 'CB' : /^[LR]W?B$/.test(l) ? 'FB' : /DM$/.test(l) ? 'DM' : /CM$/.test(l) ? 'CM' : /^(AM|[LR]W|[LR]M)$/.test(l) ? 'W' : 'ST'];
/** Who scored the coach's goals in a match worked out from club strength (before, nobody: a season he did not watch
 * had no scorers). Each goal is an own goal 3.1% of the time (P: .093 of 3.00 goals a match, the scorecard's real row),
 * else a man on the pitch's, by his place's rate, his minutes and his finishing against the place's usual, squared (E:
 * within a place, the better half of finishers scored 1.7 times as often as the rest among strikers, 1.5 among central
 * midfielders; too few goals elsewhere to say). Keyed dice, so the rest of the career rolls as it did. */
function quickScorers(D, c, placeOf, minutes, n, key) {
  const FIN = D.attrs.indexOf('finishing'), goals = {};
  const men = Object.entries(minutes).filter(([id, m]) => m > 0 && placeOf[id]).map(([id, m]) => {
    const g = scoringOf(placeOf[id]), f = (viewOf(D, c, id)?.a ?? who(D, id)?.a ?? [])[FIN] ?? 0;
    return [id, g ? g[0] * (f / g[1]) ** 2 * (m / 90) : 0];
  });
  const sum = men.reduce((x, [, w]) => x + w, 0);
  for (let k = 0; k < n; k++) {
    if (!(sum > 0) || dice(c, `${key}:og${k}`) < 0.031) continue;
    let r = dice(c, `${key}:${k}`) * sum;
    const [id] = men.find(([, w]) => (r -= w) < 0) ?? men.at(-1);
    goals[id] = (goals[id] || 0) + 1;
  }
  return goals;
}

// ---------- the dressing room: confidence, trust, one-to-ones, promises (stage 2, research 4.5) ----------
const clip = (x, a = -1, b = 1) => Math.max(a, Math.min(b, x));
const r3 = (x) => Math.round(x * 1000) / 1000;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Stage 2's dice: one draw per key from the career's seed, apart from rand(c), so the matches, injuries and the rest
 * roll exactly as they did before stage 2, and a reload still rolls the same. */
const dice = (c, key) => mulberry((c.seed ^ Math.floor(hash(key) * 4294967296)) >>> 0)();
const luck = (c, key) => Math.sqrt(-2 * Math.log(1 - dice(c, `${key}:a`))) * Math.cos(2 * Math.PI * dice(c, `${key}:b`));
/** Stage 2 fields: confidence (H, -1..1) and the norm his match ratings are judged against (rn, rz his last match
 * against it, rd its day); trust in the coach (H, 0-1, starts .5) with its dated causes (tl); his minutes in the last
 * five matches (-1: he could not play) and whether he was in the coach's own eleven last time (sh); the days of his last one-to-one and of the last time he was told why he was out;
 * a drop nobody explained yet. */
const mindOf = () => ({ conf: 0, rn: null, rz: 0, rd: null, trust: 0.5, tl: [], mh: [], sh: false, talk: -99, told: -99, drop: null });
/** What a man expects to play, as a share of the minutes he is fit for, from his level in the squad and his age (E,
 * research 4.5: the ten best outfield men and the first keeper key, the next five rotation, the rest squad, 20 and under
 * youth; a second keeper 5%, E, since keepers seldom rotate). */
export const ROLES = {
  key: { share: 0.8, name: 'key player', says: 'expects to play most matches' },
  rotation: { share: 0.5, name: 'rotation player', says: 'expects about half the minutes' },
  squad: { share: 0.25, name: 'squad player', says: 'expects a game now and then' },
  youth: { share: 0.1, name: 'youngster', says: 'hopes for the odd chance' },
  backup: { share: 0.05, name: 'second keeper', says: 'knows the first keeper plays' },
};
/** A man's place is the higher of his place by level and his place by minutes: from five matches on this season's
 * share of the matches played, before that last season's (E: 55% of the minutes or more is a key man's, 30% a
 * rotation man's). Keepers go by minutes first, the one who plays is the first keeper and a second who plays 30% or
 * more rotates. By level alone a keeper with 3,060 minutes read as the second keeper and a man with 3,294 as a squad
 * player (stage 3a QA). */
export function roles(D, c) {
  const sq = squadOf(D, c).filter((p) => c.players[p.id]), by = (a, b) => b.level - a.level || a.id - b.id, r = {}, n = ourPlayed(c);
  const share = (id) => minShare(c, c.players[id], n), byMin = (s) => (s >= 0.55 ? 'key' : s >= 0.3 ? 'rotation' : null);
  sq.filter((p) => p.role === 'GK').map((p) => [p, share(p.id)]).sort((a, b) => b[1] - a[1] || by(a[0], b[0])).forEach(([p, s], i) => { r[p.id] = !i ? 'key' : s >= 0.3 ? 'rotation' : 'backup'; });
  sq.filter((p) => p.role !== 'GK').sort(by).forEach((p, i) => {
    const lv = i < 10 ? 'key' : i < 15 ? 'rotation' : devAge(c, p) <= 20 ? 'youth' : 'squad', m = byMin(share(p.id));
    r[p.id] = m && ROLES[m].share > ROLES[lv].share ? m : lv;
  });
  return r;
}
/** The coach's league matches played this season, and a man's share of their minutes (before five, last season's). */
const ourPlayed = (c) => c.season.fixtures.reduce((n, f) => n + (f.s && (f.h === c.club || f.a === c.club) ? 1 : 0), 0);
/** Last season's minutes go against a whole league season: the club's league matches drawn this season (ourGames
 * counts only those played since 3c, so at the start every man with a match last season read as a key man). */
const lgGames = (c) => c.season.fixtures.filter((f) => f.tie == null && f.cup == null && !f.eu && !f.cc && (f.h === c.club || f.a === c.club)).length;
const minShare = (c, ps, n = ourPlayed(c)) => (!ps ? 0 : n >= 5 ? Math.min(1, (ps.min ?? 0) / (90 * n)) : ps.pm != null ? Math.min(1, ps.pm / (90 * Math.max(1, lgGames(c)))) : 0);
/** The coach's league matches a man was fit for this season: none on a day inside one of his injuries (from the day
 * he was hurt to the day he is back) and, for a man signed in January, none before he came. Asking to leave and
 * wanting a move go by his minutes in these, as the trust review does: a man out injured does not count the matches
 * he could not play. */
const fitPlayed = (c, ps) => c.season.fixtures.reduce((m, f) => {
  if (!f.s || (f.h !== c.club && f.a !== c.club)) return m;
  const d = c.season.rounds[f.r].day;
  return d < (ps.from ?? -Infinity) || (ps.hist ?? []).some((x) => d > x.day && d < x.day + x.days) ? m : m + 1;
}, 0);
const fitShare = (c, ps) => { const k = fitPlayed(c, ps); return k ? Math.min(1, (ps.min ?? 0) / (90 * k)) : 1; };
export const confWord = (x) => (x >= 0.3 ? 'flying' : x <= -0.3 ? 'low' : 'normal');
export const trustWord = (t) => (t < 0.3 ? "doesn't buy what you say" : t < 0.45 ? 'unsure of you' : t < 0.6 ? 'giving you a chance' : t < 0.75 ? 'with you' : 'believes in you');
/** Trust gates how much of what he knows he puts into a match (design/game/07-game-design.md 5.7: a man can understand
 * a point and still not buy it). Only below .5, and at most 8% at no trust at all (E, small on purpose: drills learn
 * at the same rate whatever he thinks of the coach). */
export const buy = (ps) => 1 - 0.16 * Math.max(0, 0.5 - (ps.trust ?? 0.5));
const lineOf = (role) => (role === 'GK' ? 0 : /B$/.test(role ?? '') ? 1 : /M$/.test(role ?? '') ? 2 : 3);
function shift(c, id, d, why) {
  const ps = c.players[id];
  if (!ps || !d) return;
  ps.trust = r3(clip(ps.trust + d, 0, 1));
  ps.tl.unshift({ day: c.day, up: d > 0, why });
  if (ps.tl.length > 6) ps.tl.length = 6;
}
/** His match rating (E: there is no rating model yet). 6.3; a third of a point for a win or against a loss; a tenth of
 * a point a goal for (midfield and attack) or against (keeper and defence); and from the engine what he did (ACT),
 * scaled to 90 minutes. From club strength (no engine) the rest is luck, about half a point either way. */
function rating(c, id, line, min, act, us, them) {
  return 6.3 + 0.3 * Math.sign(us - them) + (line <= 1 ? -0.12 * them : 0.1 * us) + (act == null ? 0.45 * luck(c, `rating:${id}:${c.day}`) : (act * 90) / Math.max(min, 30));
}
const are = (ids, one, many) => (ids.length > 1 ? many : one);
/** After each match: confidence, the dropped, the plan that worked, promises due, and every fifth match the minutes
 * against what each man expects. Each change is written down with its cause. */
function minds(D, c, nf, { minutes, acts, us, them, fit, played }) {
  const R = roles(D, c), moved = { flying: [], low: [], normal: [] }, worked = [], dropped = [], soft = [], sheet = new Set(xiIds(D, c.team).map(String));
  for (const [id, ps] of Object.entries(c.players)) {
    const min = Math.round(minutes[id] || 0), was = confWord(ps.conf);
    if (min >= 15) {
      const r = rating(c, id, lineOf(who(D, id)?.role), min, acts ? acts[id] ?? 0 : null, us, them), z = ps.rn == null ? 0 : clip((r - ps.rn) / 0.8);
      Object.assign(ps, { rn: r3(ps.rn == null ? r : 0.85 * ps.rn + 0.15 * r), rz: r3(z), rd: c.day, conf: 0.8 * ps.conf + 0.2 * z }); // research 4.5 (E)
      if (us > them && min >= 45 && z > 0.3) worked.push(id);
    } else if (fit.has(id)) ps.conf *= 0.97; // no games: he drifts back to his usual self (E)
    ps.conf = r3(ps.conf);
    if (confWord(ps.conf) !== was) moved[confWord(ps.conf)].push(id);
    // dropped: in the coach's own eleven and an hour or more last time, fit, out of it and under 20 minutes now (E); a
    // stand-in the assistant put in for an injured man goes back out without it counting
    const prev = ps.mh.at(-1), onSheet = ps.sh;
    ps.sh = sheet.has(id);
    ps.mh.push(fit.has(id) ? min : -1);
    if (ps.mh.length > 5) ps.mh.shift();
    if (fit.has(id) && onSheet && !ps.sh && prev >= 60 && min < 20 && (R[id] === 'key' || R[id] === 'rotation')) {
      if (c.day - ps.told <= 7) { shift(c, id, -0.015, 'left out, but you had told him why'); soft.push(id); } else { shift(c, id, -0.04, 'dropped without a word'); ps.drop = c.day; dropped.push(id); }
    }
  }
  for (const id of worked) shift(c, id, 0.01, 'your game worked for him: a win and a good match');
  if (worked.length) event(c, `Your game worked for ${names(D, worked)}.`, `A win and a good match by ${are(worked, 'his', 'their')} own standards: ${are(worked, 'he believes', 'they believe')} in what you ask a little more.`);
  if (dropped.length) event(c, `${names(D, dropped)} ${are(dropped, 'was', 'were')} dropped without a word.`, `${are(dropped, 'He', 'They')} played an hour or more last time and nobody told ${are(dropped, 'him', 'them')} why: ${are(dropped, 'he trusts', 'they trust')} you less. A talk helps, even now (tap a name in the squad).`);
  if (soft.length) event(c, `${names(D, soft)} left out, as you had told ${are(soft, 'him', 'them')}.`, `It still stings, but less: ${are(soft, 'he', 'they')} knew where ${are(soft, 'he stood', 'they stood')}.`);
  if (moved.flying.length) event(c, `${names(D, moved.flying)} ${are(moved.flying, 'is', 'are')} flying.`, 'Good games by their own standards, one after another: confidence is up, and a confident man decides a touch quicker.');
  if (moved.low.length) event(c, `${names(D, moved.low)} ${are(moved.low, 'is', 'are')} low on confidence.`, 'Below their own usual level lately. A run of good games lifts it; so does praise they have earned.');
  if (moved.normal.length) event(c, `${names(D, moved.normal)} back to ${are(moved.normal, 'his', 'their')} usual confidence.`, 'Confidence settles after a few ordinary games.');
  for (const pr of c.promises) {
    if (pr.done != null || !fit.has(String(pr.id))) continue; // an injured man's promise waits for him
    if ((minutes[pr.id] || 0) >= 45) keepWord(D, c, pr, true); else if (--pr.n <= 0) keepWord(D, c, pr, false);
  }
  c.promises = c.promises.filter((pr) => pr.done == null);
  if (played % 5 === 0) review(D, c, R);
}
/** Every five matches: his minutes in the matches he was fit for against what he expects (research 4.5). Short of 70%
 * of it costs up to .08 x his share (E: a key man left out all season loses about .45, a second keeper next to nothing). */
function review(D, c, R) {
  const short = [], happy = [];
  for (const [id, ps] of Object.entries(c.players)) {
    const ok = ps.mh.filter((m) => m >= 0), role = ROLES[R[id]];
    if (ps.inj || ok.length < 3 || !role) continue;
    const got = ok.reduce((s, m) => s + m, 0), ratio = got / (role.share * 90 * ok.length), told = c.day - ps.told <= 35;
    const at = `${plural(got, 'minute')} in the last ${plural(ok.length, 'match', 'matches')} he was fit for, where a ${role.name} ${role.says}`;
    const d = -0.08 * role.share * (1 - ratio / 0.7) * (told ? 0.5 : 1);
    if (ratio < 0.7 && d <= -0.01) { shift(c, id, d, `${at}${told ? '; you had told him why' : ''}`); short.push(id); } // a youngster or second keeper shrugs it off
    else if (ratio >= 0.9 && ps.trust < 0.75) { shift(c, id, 0.02, `${at}, and he got that`); happy.push(id); }
  }
  if (short.length) event(c, `${names(D, short)} ${are(short, 'wants', 'want')} more minutes.`, `Each man expects minutes from where he stands in the squad (tap a name to see): ${are(short, 'he had', 'they had')} too few in the last five matches, so ${are(short, 'he trusts', 'they trust')} you less. Telling a man why he is out halves it.`);
  if (happy.length) event(c, `${names(D, happy)} ${are(happy, 'is', 'are')} happy with ${are(happy, 'his', 'their')} minutes.`, `Playing what ${are(happy, 'he expects', 'they expect')} from where ${are(happy, 'he stands', 'they stand')} in the squad: ${are(happy, 'he trusts', 'they trust')} you a little more.`);
}
/** One-to-ones (design/game/07-game-design.md 5.7; promises as ledger entries with witnesses, design/raw/coach-club-
 * power-and-people-management.md:286). One talk a man a week (E) so it cannot be spammed. */
export const TALKS = { why: 'Tell him why he is out', next: 'Promise he plays the next match', three: 'Promise him a game in the next three', praise: 'Praise his form', demand: 'Demand more from him' };
export const PROMISE = { next: { n: 1, say: 'at least half of the next match he is fit for' }, three: { n: 3, say: 'at least half a match in the next three he is fit for' } };
export function talksFor(D, c, id) {
  const ps = c.players[id];
  if (!ps || (c.phase !== 'plan' && c.phase !== 'matchday')) return { wait: 'One-to-ones are for the season.', open: null, list: [] };
  const wait = c.day - ps.talk < 7 ? `You talked to him on ${dateText(ps.talk)}. One talk a week: the next from ${dateText(ps.talk + 7)}.` : null;
  const inXi = xiIds(D, c.team).map(Number).includes(Number(id)), open = c.promises.find((p) => p.id === Number(id)) ?? null;
  const no = { why: ps.inj ? 'He is injured: he knows why he is out.' : inXi && ps.drop == null ? 'He is in your eleven.' : null, next: open ? 'He already has your word.' : ps.inj ? 'He is injured.' : null };
  no.three = no.next;
  return { wait, open, list: Object.keys(TALKS).map((k) => ({ k, say: TALKS[k], no: wait ?? no[k] ?? null })) };
}
export function talk(D, c, id, k) {
  const ps = c.players[id], x = talksFor(D, c, id).list.find((o) => o.k === k);
  if (!x || x.no) return null;
  ps.talk = c.day;
  let reply;
  if (k === 'why') {
    ps.told = c.day;
    if (ps.drop != null) { shift(c, id, 0.025, 'you told him why he was left out'); ps.drop = null; reply = 'He listens. It still hurts, but he knows where he stands, and he trusts you a little more for saying it.'; }
    else reply = 'He takes it in. He knows what he has to do to get back in, and being left out will sting less.';
  } else if (k === 'next' || k === 'three') {
    const wit = witnesses(D, c, id);
    c.promises.push({ id: Number(id), k, n: PROMISE[k].n, day: c.day, wit, done: null });
    reply = `He takes you at your word: ${PROMISE[k].say}. Word gets round: ${names(D, wit)} know about it.`;
  } else if (k === 'praise') {
    if (ps.rd != null && c.day - ps.rd <= 10 && ps.rz >= 0) { ps.conf = r3(Math.min(1, ps.conf + 0.08)); if (ps.trust < 0.6) shift(c, id, 0.01, 'praise he had earned'); reply = 'He enjoys it: he knows he played well. His confidence is up.'; }
    else { shift(c, id, -0.02, 'praise he knew he had not earned'); reply = `He shrugs it off: he knows he ${ps.rd != null && c.day - ps.rd <= 10 ? 'did not play well' : 'has not played lately'}. He trusts what you say a little less.`; }
  } else if (ps.trust >= 0.5) { ps.conf = r3(Math.min(1, ps.conf + 0.05)); shift(c, id, -0.01, 'you demanded more of him'); reply = 'He nods. He trusts you enough to take it, and he wants to show you.'; }
  else { ps.conf = r3(Math.max(-1, ps.conf - 0.08)); shift(c, id, -0.03, 'you demanded more of him, and he did not take it well'); reply = 'He takes it badly: he does not trust you enough to hear it. His confidence and his trust in you are down.'; }
  event(c, `You talked to ${surname(who(D, id).name)}: ${TALKS[k][0].toLowerCase()}${TALKS[k].slice(1)}.`, reply);
  return reply;
}
/** Who hears of a promise: the two closest to him, countrymen first, then men in his line, then the nearest in age (E). */
function witnesses(D, c, id) {
  const me = who(D, id);
  return squadOf(D, c).filter((p) => p.id !== Number(id) && c.players[p.id])
    .map((p) => [p.id, (p.nat === me.nat ? 0 : 2) + (lineOf(p.role) === lineOf(me.role) ? 0 : 1) + Math.abs((p.age ?? 25) - (me.age ?? 25)) / 10])
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]).slice(0, 2).map(([x]) => x);
}
/** A promise kept or broken: him +.06 / -.10, each witness +.02 / -.04 (E). */
function keepWord(D, c, pr, kept) {
  pr.done = kept;
  const name = surname(who(D, pr.id).name), heard = pr.wit.filter((w) => c.players[w]);
  shift(c, pr.id, kept ? 0.06 : -0.1, kept ? 'you kept your promise to him' : 'you broke your promise to him');
  for (const w of heard) shift(c, w, kept ? 0.02 : -0.04, `you ${kept ? 'kept' : 'broke'} your promise to ${name}`);
  event(c, kept ? `You kept your word to ${name}.` : `You broke your promise to ${name}.`, `You promised him ${PROMISE[pr.k].say}. ${kept ? 'He trusts you more' : 'He trusts you less'}${heard.length ? `, and so ${heard.length > 1 ? 'do' : 'does'} ${names(D, heard)}, who heard about it` : ''}.`);
}

// ---------- the board (research 4.8 and 2.5) ----------
const HONEYMOON = 8; // matches before results count (Hope 2003, P)
const TRAPDOOR = 0.74; // points a match, the last five weighing 47% (Hope 2003, P); under it the hazard doubles (E)
// monthly sacking hazard (Bachan, Reilly and Witt: 24.2% of 91 English managers gone by April, P): .022 meets it with the
// leagues' real last days and the losing-run decision (careercheck 24.1%); it was .03 when seasons ended in March to early May
const SACK_MONTH = 0.022;
const MEETINGS = [6, 12]; // design/game/07-game-design.md:339
const K_FORM = 1.55; // E: how fast the hazard climbs as form falls below the league's usual 1.35 points a match
// E: after each defeat in a run of 5 or more the board may act there and then, 12% at the 5th, 24% at the 6th and so
// on (times its patience). Form alone carries last season's results for 15 matches, and the monthly hazard tops out,
// so a board kept a coach through 18 straight defeats after a 3rd place (v1 QA)
const RUN = 0.12;
/** Defeats in a row at the end of the board's record. */
const lostInRow = (pts) => { let n = 0; for (let i = pts.length - 1; i >= 0 && pts[i] === 0; i--) n++; return n; };
const down = (league, n) => (league === 'MLS' ? 0 : n >= 20 ? 3 : n >= 16 ? 2 : 1); // E: places that go down or into a play-out
/** The aim: the club's strength rank in its league at the season start, with two places of slack (E). */
function aimOf(D, c) {
  const st = c.season.str, n = c.season.clubs.length, rank = 1 + c.season.clubs.filter((x) => st[x] > st[c.club]).length;
  return c.season.div === 2 ? tierAim(T2.TIERS[c.league], rank, n) : aimFor(c.league, rank, n);
}
export function aimFor(league, rank, n) {
  const dn = down(league, n), floor = n - (dn || 3), L = Math.min(rank + 2, floor), at = `${ordinal(L)} or higher`;
  const [short, say] = rank <= 2 ? ['a title challenge', `challenge for the title and finish ${at}`] : L <= Math.round(n / 3) ? ['a place near the top', `finish near the top, ${at}`]
    : L <= n / 2 ? ['the top half', `finish in the top half, ${at}`] : L < floor ? ['a safe place in mid-table', `finish safely in mid-table, ${at}`]
      : dn ? ['staying up', `stay up: ${at}`] : ['keeping clear of the bottom', `keep clear of the bottom: ${at}`];
  return { L, rank, n, short, say: `${say}.` };
}
/** safe: a board that never sacks, for the checks that play whole seasons (careercheck.mjs). */
function newBoard(D, c) { return { aim: aimOf(D, c), cup: cupAimOf(D, c), eu: euAimOf(D, c), cc: ccAimsOf(D, c), pts: [], hm: HONEYMOON, last: null, pat: 1, meets: [], safe: false }; }
/** The board's cup aim from the club's strength rank (cup.js cupAim, E), counted from the round the club enters; null
 * when the club is not in the cup this season. at: the round index to reach (cupRun's scale). */
function cupAimOf(D, c) {
  const C = c.season.cup;
  if (!C) return null;
  const e = C.enter.findIndex((xs) => xs.includes(c.club));
  if (e < 0) return null;
  const st = c.season.str, n = c.season.clubs.length, rank = 1 + c.season.clubs.filter((x) => st[x] > st[c.club]).length, a = K.cupAim(rank, n, C.rounds.slice(e));
  return { at: e + a.at, short: a.short, say: a.say, why: `Your club is ${strongest(rank, n)}${e ? `, and enters in the ${C.rounds[e].name.toLowerCase()}` : ''}.` };
}
/** How a cup run reads against the aim. */
function cupWords(c, S = c.season, aim = c.board.cup) {
  const C = S.cup, run = SE.cupRun(S, c.club);
  if (!C || run == null) return null;
  const won = C.winner === c.club, k = Math.min(run, C.rounds.length - 1), out = won ? `won the ${C.name}` : k === C.rounds.length - 1 ? 'lost the final' : `went out in the ${C.rounds[k].name.toLowerCase()}`;
  return { run, won, met: aim ? run >= aim.at : null, words: `${cap(out)}${aim ? aimText(aim, run >= aim.at) : ''}.${C.winner && !won ? ` Winners: ${C.winner}.` : ''}` };
}
/** Points a match with 47% on the last five and the rest on the fifteen before (Hope 2003; the 15 is E). */
export const wppg = (pts) => { const a = pts.slice(-5), b = pts.slice(-20, -5); return a.length ? (b.length ? 0.47 * mean(a) + 0.53 * mean(b) : mean(a)) : null; };
/** The board's mood (H): form against the usual 1.35 points a match, the gap to the aim, the trapdoor, all E. */
function mood(c, pos) {
  const B = c.board, w = wppg(B.pts) ?? 1.35;
  return { w, x: Math.exp(-K_FORM * (w - 1.35)) * clip(Math.exp(0.15 * (pos - B.aim.L)), 0.5, 3) * (w < TRAPDOOR ? 2 : 1) };
}
export const ppgText = (w) => `${(Math.round(w * 10) / 10).toFixed(1)} points a match`;
export const formWords = (w) => `${w >= 2 ? 'excellent' : w >= 1.6 ? 'good' : w >= 1.2 ? 'steady' : w >= TRAPDOOR ? 'poor' : 'very poor'} form lately (${ppgText(w)})`;
function boardAfter(D, c, nf, { us, them, pos, n, played, last }) {
  const B = c.board;
  B.pts.push(us > them ? 3 : us === them ? 1 : 0);
  if (B.pts.length > 20) B.pts.shift();
  if (B.hm > 0 && --B.hm === 0) { B.last = c.day; event(c, `Your first ${HONEYMOON} matches are behind you.`, 'From now on the board judge you on results: points a match, the last five counting most, and where you stand against their aim.'); }
  const m = mood(c, pos);
  if (MEETINGS.includes(played)) meet(c, pos, m, played);
  if (B.hm > 0 || last || B.safe) return;
  const dt = c.day - (B.last ?? c.day), h = Math.min(0.9, SACK_MONTH * m.x * B.pat), roll = dice(c, `board:${c.idx}:${c.day}`);
  // the run counts from the board's first judged match on: not on the day its clock starts (the honeymoon's 8th match,
  // a season's opener), so no coach goes inside his honeymoon
  const run = lostInRow(B.pts), q = dt > 0 && run >= 5 ? Math.min(0.9, RUN * (run - 4) * B.pat) : 0;
  B.last = c.day;
  if (roll < 1 - (1 - h) ** (dt / 30.44) * (1 - q)) sack(c, pos, n);
}
function meet(c, pos, m, played) {
  const B = c.board, A = B.aim, gap = pos - A.L, v = m.x < 0.8 ? 0 : m.x < 1.6 ? 1 : 2;
  const where = gap <= 0 ? `${ordinal(pos)}, on course for ${A.short}` : `${ordinal(pos)}, ${gap} place${gap > 1 ? 's' : ''} short of ${A.short}`;
  const words = `${cap(where)} after ${played} matches, with ${formWords(m.w)}. ${['You have their backing.', 'They are watching the next few results.', 'Results must improve, and soon.'][v]}`;
  B.meets.push({ day: c.day, season: c.idx, v, words });
  if (B.meets.length > 12) B.meets.shift();
  event(c, `Board meeting: ${['they are pleased with you', 'they want more', 'they are worried'][v]}.`, words);
}
function sack(c, pos, n) {
  const B = c.board, five = B.pts.slice(-5).reduce((s, x) => s + x, 0), me = table(c).find((r) => r.club === c.club);
  const why = `${ordinal(pos)} of ${n} after ${plural(me.p, 'match', 'matches')}, where the aim was ${B.aim.short}, with ${plural(five, 'point')} from the last five.`;
  c.sacked = { day: c.day, label: c.season.label, pos, of: n, p: me.p, w: me.w, d: me.d, l: me.l, gf: me.gf, ga: me.ga, pts: me.pts, why, club: c.club, league: c.league, weeks: 0, games: B.pts.length };
  c.phase = 'sacked';
  // a window open at the club is no longer his: its business stays with the club (none of it follows him)
  c.tw = null;
  c.seasons.push({ label: c.season.label, league: c.league, club: c.club, pos, of: n, p: me.p, w: me.w, d: me.d, l: me.l, gf: me.gf, ga: me.ga, pts: me.pts, champion: null, scorers: [], minutes: [], settle: c.settle, injuries: c.injuries ?? 0,
    board: { aim: B.aim.say, met: false, words: why }, sacked: true, aimL: B.aim.L, n });
  c.offers = [];
  event(c, `The board of ${c.club} have sacked you.`, why);
}
/** What the club page shows of the board: the aim, where you stand, form, honeymoon left, the meetings. */
export function boardNow(c) {
  const B = c.board, tb = table(c), pos = tb.findIndex((r) => r.club === c.club) + 1, me = tb[pos - 1], next = MEETINGS.find((k) => k > me.p);
  const done = c.season.fixtures.filter((f) => f.s && f.cup == null && !f.eu && !f.cc && (f.h === c.club || f.a === c.club)).length;
  return { aim: B.aim, pos, played: me.p, w: wppg(B.pts), hm: B.hm, left: Math.max(0, leagueGames(c) - done), trap: TRAPDOOR, next: next && { at: next, in: next - me.p }, last: B.meets.filter((x) => x.season === c.idx).at(-1) ?? null };
}
/** The season's review: aim met or missed, in words; a miss makes the board quicker to act next season (H, E). */
function boardReview(c, pos) {
  const A = c.board.aim, by = pos - A.L, met = by <= 0;
  c.board.pat = met ? 0.85 : by >= 4 ? 1.6 : 1.3;
  return { aim: A.say, met, words: met ? `Aim ${by <= -3 ? 'beaten' : 'met'}: ${ordinal(pos)}, where they wanted ${A.short}. ${by <= -3 ? 'The board are delighted.' : 'The board are happy.'}`
    : `Aim missed: ${ordinal(pos)}, where they wanted ${A.short} (${ordinal(A.L)} or higher). ${by >= 4 ? 'The board are angry and will be quicker to act next season.' : 'The board expect better next season.'}` };
}

// ---------- seasons that change the squad (stage 3a) ----------
// Development and ageing (growth.js), retirements, the academy's intake, contracts and the other clubs' summer. Each
// rolls once a season, at its end, from keyed dice: a reload or a second look never changes an answer.

/** The men the career made (its academy's youngsters) live in the save; the pack's index learns them on load, over any
 * an earlier career in this page made (only one career is played at a time). */
export function register(D, c) {
  for (const m of c.made ?? []) D.byId.set(m.id, m);
}
const ourGames = (c) => c.season.fixtures.filter((f) => f.s && (f.h === c.club || f.a === c.club)).length;
const shareOf = (c, ps) => Math.min(1, (ps.min ?? 0) / (90 * Math.max(1, ourGames(c))));
const daysOut = (c, ps) => { const s = c.season.rounds[0].day - 7; return (ps.hist ?? []).filter((h) => h.day >= s).reduce((n, h) => n + h.days, 0); };
const num = (n) => Math.round(n).toLocaleString('en-US');
const seasonName = (c, idx) => labelOf(c, c.season.yi + idx - c.idx);
/** Once a season, at its end: each of your men changes by the schedule for his age (8.1, decision 12), his own profile
 * (8.4, hidden) and luck. Minutes move it (11.1, E: a regular grows half as fast again as a man who hardly plays and
 * holds his legs longer), and so do injuries: through the minutes they cost, and 60 days or more out takes 1% off his
 * repeat sprints and his power (11.3: a small lasting loss, its size E). */
function grow(D, c) {
  for (const [id, ps] of Object.entries(c.players)) {
    const p = who(D, id);
    if (!p || !ps.dv) continue;
    const age = devAge(c, p), share = shareOf(c, ps), out = daysOut(c, ps), st = G.yearStep(age, profOf(c, id), share, noiseOf(c, id, c.idx));
    if (out >= 60) { st[1] *= 0.99; st[2] *= 0.99; }
    ps.dv = ps.dv.map((x, k) => r4(x * st[k]));
    ps.dc = { s: c.idx, age, share: r3(share), out, min: ps.min, pm: ps.pm, loan: ps.loan?.s === c.idx ? ps.loan.club : null, d: st.map((x) => r4(x - 1)) };
  }
}
/** How a man changed at the last season's end, in words, with the causes: { head, words, why, dl } ("He slowed",
 * ["slower over 40 m"], "33, and fewer minutes (640, from 1,900)", the change of level). Null when he has not been
 * through a season's end yet. */
export function changeOf(D, c, id) {
  const p = who(D, id), ps = c.players[id];
  if (!p) return null;
  let d, bits = [];
  if (ps) {
    if (!ps.dc) return null;
    const { age, share, min, pm, out, loan } = ps.dc;
    d = ps.dc.d;
    if (knownAge(p)) bits.push(String(age));
    if (loan) bits.push(`on loan at ${loan} (${min ? `${num(min)} league minutes` : 'no league minutes'})`);
    else if (pm != null && pm >= 450 && min < 0.8 * pm) bits.push(min ? `fewer minutes (${num(min)}, from ${num(pm)})` : `no minutes (from ${num(pm)})`);
    else if (share >= 0.6) bits.push(`a regular (${num(min)} minutes)`);
    else if (share < 0.25) bits.push(min ? `few minutes (${num(min)})` : 'no minutes');
    if (out >= 60) bits.push(`${out} days out injured`);
  } else {
    const now = dvOf(D, c, id), was = dvOf(D, c, id, c.idx - 1) ?? ONES;
    if (!now) return null;
    d = now.map((x, k) => x / was[k] - 1);
    if (knownAge(p)) bits.push(String(ageOf(c, p) - 1));
  }
  const gk = p.role === 'GK', seen = G.GROUPS.map((g, k) => [g, d[k]])
    .filter(([g, x]) => (gk ? g !== 'speed' && g !== 'sprints' : g !== 'gk') && Math.abs(x) >= G.SEEN[g])
    .sort((a, b) => Math.abs(b[1]) / G.SEEN[b[0]] - Math.abs(a[1]) / G.SEEN[a[0]]).slice(0, 3);
  const dv = dvNow(D, c, id) ?? ONES, dl = G.levelNow(D, p, dv) - G.levelNow(D, p, dv.map((x, k) => x / (1 + d[k])));
  const slowed = seen.some(([g, x]) => x < 0 && (g === 'speed' || g === 'phys'));
  const head = dl >= 0.003 ? 'He improved' : dl <= -0.003 ? (slowed ? 'He slowed' : 'He slipped') : 'Much the same';
  return { head, words: seen.map(([g, x]) => G.WORDS[g][x > 0 ? 0 : 1]), why: bits.length > 1 ? `${bits.slice(0, -1).join(', ')}, and ${bits.at(-1)}` : bits[0] ?? '', dl };
}
/** The staff's guess at his ceiling (12.3): a band, never one number, from the usual peak for his age and level,
 * his true one seen through noisy reports (two a season he is with you, E; one for anyone else) and a bias per save
 * and position. Only up to 27: after that a man is at about the level he will keep (E). An academy youngster is
 * judged as he will start: on the summer's page a year older (his level is the one he starts the season with), on the
 * academy's one report until his first season with you is played, then two a season; so the band he signed on is
 * the band his card shows when the season starts. The band starts at his level now at the lowest: his best cannot be
 * under where he is. */
export function ceilingOf(D, c, id) {
  const p = who(D, id), offered = c.end?.youth?.some((y) => y.id === Number(id)) && !c.players[id];
  if (!p || devAge(c, p) + (offered ? 1 : 0) > 27) return null;
  const dv = dvNow(D, c, id) ?? ONES, ps = c.players[id], age = devAge(c, p) + (offered ? 1 : 0);
  const prior = 100 * G.project(D, p, dv, age).peak, truth = 100 * G.project(D, p, dv, age, profOf(c, id)).peak;
  const n = ps ? Math.min(12, p.made ? 1 + 2 * (c.idx - (ps.j ?? 0)) : 2 * (c.idx - (ps.j ?? 0) + 1)) : 1;
  return G.ceilingBand(prior, truth, 4 * luck(c, `bias:${G.classOf(p)}`), Array.from({ length: n }, (_, k) => luck(c, `scout:${id}:${k}`)), 100 * levelOf(D, c, id));
}
/** His contract in words: "until the end of 2028/29", and whether that is an estimate. */
export function contractOf(D, c, id) {
  const ps = c.players[id];
  if (!ps || ps.until == null) return null;
  const left = ps.until - c.idx;
  return { text: `until the end of ${seasonName(c, ps.until)}`, left, est: Boolean(ps.ue), words: left <= 0 ? 'runs out this season' : left === 1 ? 'one more season after this' : `${left} more seasons after this` };
}
/** Retirements (growth.js retireP: the dump's exits by age, keeper or not, and minutes, past the moves of men of 28-29,
 * E): at 34-35 an outfield regular stops 14% of the time, a man whose minutes fell 35%. A torn ACL adds 3.3% a season
 * for five seasons (11.3: 15.65% retired within five, P). */
function retiring(D, c) {
  const out = [];
  for (const [id, ps] of Object.entries(c.players)) {
    const p = who(D, id);
    if (!p) continue;
    const age = devAge(c, p), full = 90 * Math.max(1, leagueGames(c)), kind = G.minutesKind(ps.min, ps.pm, full), falling = kind === 'falling';
    const acl = (ps.hist ?? []).some((h) => h.k === 'acl' && c.day - h.day <= 5 * 365), P = G.retireP(age, kind, G.classOf(p) === 'gk') + (acl ? G.ACL_RETIRE : 0);
    if (!P || dice(c, `ret:${c.idx}:${id}`) >= P) continue;
    // the why reads after 'He retires': 'at 35', 'at 35: his minutes fell from 2,700 to 900', 'at 34: only 600 minutes
    // this season', 'after a torn ACL ...'; a regular who stops gives only his age
    const few = !falling && ps.min < 0.6 * full && (ps.min ? `only ${num(ps.min)} minutes this season` : 'no minutes this season');
    const at = knownAge(p) ? `at ${age}` : '', because = [falling && `his minutes fell from ${num(ps.pm)} to ${num(ps.min)}`, few, acl && 'a torn ACL in the last five years'].filter(Boolean).join(' and ');
    out.push({ id: Number(id), why: at && because ? `${at}: ${because}` : at || (because && `after ${because}`) });
  }
  return out;
}
/** Men whose contracts run out now: the coach offers a new one or lets them go. The length is drawn from the dump's
 * contracts by age (P); the answer comes at once (E: trust, minutes against what his role expected, age). */
function dealsOf(D, c, ret) {
  const R = roles(D, c), out = new Set(ret.map((r) => r.id));
  return Object.entries(c.players).filter(([id, ps]) => ps.until != null && ps.until <= c.idx && !out.has(Number(id))).map(([id, ps]) => {
    // a second keeper knows the first keeper plays: a season without minutes is what he expected, as the weekly trust
    // reads it too; more than his share still counts as more
    const age = devAge(c, who(D, id)) + 1, role = R[id] ?? 'squad', got = shareOf(c, ps) / ROLES[role].share, ratio = role === 'backup' ? Math.max(1, got) : got;
    return { id: Number(id), role, len: G.lengthDraw(age, dice(c, `len:${c.idx}:${id}`)), P: r3(G.acceptP(ps.trust, ratio, age)), ratio: r3(ratio), pick: null, ok: null, why: '' };
  });
}
/** His answer in words: what drew him to it first, then what pulled the other way ("Signs for 3 seasons, though he is
 * unsure of you and wanted more football (273 minutes, ...)"), so a yes never reads as if his doubts made it. */
function dealWhy(D, c, d, ok) {
  const ps = c.players[d.id], p = who(D, d.id), age = devAge(c, p) + 1, R = ROLES[d.role], pro = [], con = [];
  if (ps.trust >= 0.6) pro.push(ok ? 'he believes in you' : 'he likes working with you'); else if (ps.trust < 0.45) con.push('he is unsure of you');
  // the words follow the contract row's ("more than he expected" from 1.2 times his place's minutes)
  if (d.ratio >= 1.2) pro.push(`he got more minutes than he expected (${num(ps.min)})`);
  else if (d.ratio >= 1 && ps.min > 0) pro.push(`he got the minutes he expected (${num(ps.min)})`);
  else if (d.ratio < 0.6) con.push(`he wanted more football (${num(ps.min)} minutes, where a ${R.name} ${R.says})`);
  // age is named where acceptP's age term is as big as at 31 (0.32 either way): for him from 31, against him from 21 to
  // 23 whatever his minutes (young men move more); under 21 it is small and for him
  if (knownAge(p) && age >= 31) pro.push(`at ${age} he is glad of a deal`); else if (knownAge(p) && age >= 21 && age <= 23) con.push(`at ${age} he wants to keep his options open`);
  // a no with nothing against it is the chance the game does not model (family, a move abroad): say so, rather than a
  // bare "Says no, though he likes working with you"
  const [lead, why, but] = ok ? [`Signs for ${plural(d.len, 'season')}`, pro, con] : [con.length ? 'Says no' : 'Says no, for reasons of his own', con, pro];
  return `${lead}${why.length ? `: ${why.join('; ')}` : ''}${but.length ? `, though ${but.join(' and ')}` : ''}.`;
}
/** The coach's answer on a man out of contract: 'offer' (his answer comes now and is final) or 'go' (can be undone
 * until the season starts). */
export function decide(D, c, id, pick) {
  const d = c.end?.deals.find((x) => x.id === Number(id));
  if (!d || d.ok != null || (pick !== 'offer' && pick !== 'go')) return false;
  d.pick = pick;
  if (pick === 'offer') { d.ok = dice(c, `renew:${c.idx}:${id}`) < d.P; d.why = dealWhy(D, c, d, d.ok); } else d.why = 'You let him go: he leaves when his contract ends.';
  return true;
}
// the academy: 3 to 6 a season (Dugdale: 4.4 professional contracts a year, P), of 17, positions in the usual mix (E)
const MIX = [['gk', 0.1], ['cb', 0.2], ['fb', 0.15], ['cm', 0.25], ['w', 0.15], ['f', 0.15]];
const PEAK = { gk: 29, cb: 28, fb: 26, cm: 26, w: 26, f: 26 };
const CACHE = new WeakMap();
const cached = (D, key, make) => { let m = CACHE.get(D); if (!m) CACHE.set(D, (m = new Map())); if (!m.has(key)) m.set(key, make()); return m.get(key); };
/** Pack men of 22 to 30 by kind: a youngster takes one's shape of abilities, height, foot and positions. */
const templates = (D) => cached(D, 'tpl', () => { const by = {}; for (const p of D.players) if (knownAge(p) && p.age >= 22 && p.age <= 30 && p.level > 0.3) (by[G.classOf(p)] ??= []).push(p); return by; });
/** First and last names of the pack's men from the league's country, to recombine (never a real man's full name), and
 * none that reads as one known man's: a name stays when three men carry it or one who carries it is little known (25
 * or under, under 900 league minutes last season and under the country's median level). With every name in, "Bobby
 * Saka" at Chelsea read as Bukayo Saka's kin; this keeps 75 of England's 288 last names and drops Saka, Rashford,
 * Kane, Bellingham, Oxlade-Chamberlain and the like (E). Where that leaves under 30, little known at any age (the
 * Czech, Swiss, Austrian, Croatian and Scottish pools), then every name. */
const namesFor = (D, league) => cached(D, `names:${league}`, () => {
  const men = D.players.filter((p) => p.league === league && p.nat), n = {};
  for (const p of men) n[p.nat] = (n[p.nat] ?? 0) + 1;
  const nat = Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, two = D.players.filter((p) => p.nat === nat && p.name.split(' ').length >= 2);
  const lv = two.map((p) => p.level).sort((a, b) => a - b), med = lv[Math.floor(lv.length / 2)], low = (p) => (p.last ?? p.min ?? 0) < 900 && p.level < med;
  const pool = (key) => {
    const by = new Map();
    for (const p of two) { const x = key(p); if (!by.has(x)) by.set(x, []); by.get(x).push(p); }
    for (const quiet of [(p) => low(p) && knownAge(p) && p.age <= 25, low]) {
      const s = [...by].filter(([, ps]) => ps.length >= 3 || ps.some(quiet)).map(([x]) => x);
      if (s.length >= 30) return s.sort();
    }
    return [...by.keys()].sort();
  };
  return { nat, first: pool((p) => p.name.split(' ')[0]), last: pool((p) => surname(p.name)), all: cached(D, 'all', () => new Set(D.players.map((p) => p.name))) };
});
/** A man the game makes up: the academy's youngsters, and other clubs' signings once no real man of the age is free. He
 * takes a pack man's shape of abilities, height, foot and positions, scaled to the level asked now (or, for a
 * youngster, to the peak he would reach on the usual schedule), a name recombined from the league's country (never a
 * real man's full name), a look, and no Transfermarkt data. j0 is the season his abilities are for. */
function madeMan(D, c, key, { cls, age, j0, club, level = null, peak = null, used, avoid = null }) {
  const u = (s) => dice(c, `${key}:${s}`), pool = templates(D)[cls], t = pool[Math.floor(u('t') * pool.length)];
  let a, lv;
  if (peak != null) {
    let Gv = [...ONES];
    for (let x = age; x < PEAK[cls]; x++) { const st = G.yearStep(x, G.STANDARD, null, null); Gv = Gv.map((g, j) => g * st[j]); }
    const per = G.devArr(D, Gv);
    a = t.a.map((v, i) => Math.max(0.03, Math.min(0.97, (v * peak) / t.level)) / per[i]);
    lv = peak - G.levelNow(D, { ...t, level: 0, a }, Gv);
  } else {
    a = t.a.map((v) => Math.max(0.03, Math.min(0.97, (v * level) / t.level)));
    lv = level;
  }
  // never a last name a man at his club has now (the match labels men by it), nor the first or last name of a boy of
  // the same summer (avoid: their names; two boys called Reigan in one intake of three read as made up)
  const N = namesFor(D, c.league), mates = new Set([...rosterOf(D, c, club).map((p) => surname(p.name)), ...(avoid ?? []).map(surname)]);
  const firsts = new Set((avoid ?? []).map((n) => n.split(' ')[0]));
  let name = null;
  for (let tries = 0; tries < 30 && !name; tries++) {
    const f = N.first[Math.floor(u(`f${tries}`) * N.first.length)], l = N.last[Math.floor(u(`l${tries}`) * N.last.length)], s = `${f} ${l}`;
    if (f && l && f !== l && !mates.has(l) && !firsts.has(f) && !N.all.has(s) && !used.has(s)) name = s;
  }
  name ??= `${N.first[Math.floor(u('f') * N.first.length)] ?? 'Academy'} ${N.last[Math.floor(u('l') * N.last.length)] ?? 'Player'} ${Math.floor(u('n') * 90) + 10}`;
  used.add(name);
  // his id comes from the key alone: it steps past real men and this career's own, never past men another career in
  // the same page made, so a reload or a second career never changes it
  let id = 3e9 + Math.floor(hash(key) * 1e9);
  while ((D.byId.has(id) && !D.byId.get(id).made) || used.has(id)) id++;
  used.add(id);
  return { id, name, club, league: c.league, role: t.role, level: r3(lv), foot: t.foot, age: age - j0, nat: N.nat, shirt: null, min: 0, pos: { ...t.pos }, a: a.map(r3),
    height: t.height, until: null, made: true, j0, look: { s: Math.floor(u('s') * 8), h: Math.floor(u('h') * 6), y: Math.floor(u('y') * 4) }, key: '' };
}
/** The names (and made men's ids) a new made man must not repeat. */
const madeNames = (D, c) => new Set([...Object.keys(c.players).map((id) => who(D, id)?.name), ...(c.made ?? []).flatMap((m) => [m.name, m.id])]);
/** The academy's youngsters this summer (E: their quality against the club's eleven at the career's start, and the
 * assistant's choice of them: those the scouts' middle guess puts within `bar` points of the eleven or that fill a
 * thin place, `most` a season). One a season gives 0.7 to 1.0 debuts but squads that age past 28.2, the real clubs'
 * 95th percentile, with no transfers yet; two keep the age in the real band and give 1.3 to 1.8 debuts a season at a
 * club (1.5 on average) against Carpels' about one, as signed boys cover injuries in squads smaller than real ones.
 * market: the most with the transfer market open, when loans and sales make room (the dump's 2.0 debuts a club-season, P). */
export const YOUTH = { mean: -0.1, sd: 0.05, bar: 0, most: 2, market: 3 };
function intake(D, c) {
  const n = 3 + Math.floor(4 * dice(c, `yn:${c.idx}`)), xi = cached(D, `xi0:${c.club}`, () => xiLevel(D, fromClub(D, c.club))), used = madeNames(D, c), out = [];
  const shirts = new Set(Object.keys(c.players).map((id) => who(D, id)?.shirt));
  let keeper = false;
  for (let k = 0; k < n; k++) {
    const key = `youth:${c.seed}:${c.club}:${c.idx}:${k}`;
    // one keeper a summer at most (an academy year has one or two): after him the draw goes to the outfield kinds
    const mix = keeper ? MIX.filter(([m]) => m !== 'gk') : MIX;
    let x = dice(c, `${key}:c`) * mix.reduce((t, [, w]) => t + w, 0), cls = mix.at(-1)[0];
    for (const [m, w] of mix) { if (x < w) { cls = m; break; } x -= w; }
    keeper ||= cls === 'gk';
    const peak = Math.max(0.3, Math.min(0.9, xi + YOUTH.mean + YOUTH.sd * luck(c, `${key}:p`)));
    const m = madeMan(D, c, key, { cls, age: 17, j0: c.idx + 1, club: c.club, peak, used, avoid: out.map((b) => b.name) });
    for (let s = 30; s < 100; s++) if (!shirts.has(s)) { m.shirt = s; shirts.add(s); break; }
    out.push(m);
  }
  return out;
}
/** The coach's answer on an academy youngster: 'sign' (a first contract) or 'go'; he can change it until the season
 * starts. */
export function youthPick(D, c, id, pick) {
  const y = c.end?.youth.find((x) => x.id === Number(id));
  if (!y || (pick !== 'sign' && pick !== 'go')) return false;
  y.pick = pick;
  return true;
}
/** The season a contract runs to for a man abroad the career does not follow, as of season s: his pack contract, then
 * new ones drawn by age. */
function contractEnd(D, c, id, s) {
  const p = who(D, id);
  let u = untilOf(D, c, id);
  for (let k = 0; u < s && k < 12; k++) u += G.lengthDraw(baseAge(p) + u + 1, dice(c, `olen:${id}:${u}`));
  return u;
}
const endsAt = (D, c, id, s) => contractEnd(D, c, id, s) === s;
const taken = (c) => new Set([...Object.keys(c.players).map(Number), ...Object.keys(c.loans ?? {}).map(Number), ...Object.keys(c.abroad ?? {}).map(Number), ...(c.retired ?? []), ...(c.gone ?? []).map((g) => g.id), ...Object.values(c.others ?? {}).flatMap((o) => o.sq.map(([id]) => Number(id)))]);
/** Free agents in case the squad runs short: two of each kind, at about the level of your 15th to 22nd man, each aged
 * as a man drawn from the pack's own summer's free agents (P: the men of other leagues, 21 to 33, whose contracts end
 * in 2027). The pack is one season's snapshot: its men abroad age a year a season and no cohort comes after them (the
 * boys who would come up from academies are not in it; with real men only the free agents went from 26.2 in seasons
 * 1-3 to 29.0 in seasons 7-9, 20 seeds). So a free agent is a real man from another league whose contract ends now and
 * whose club lets him go (E: 40%), within a year of that age or else the nearest, as often as the pack still has men of
 * that age against its start; otherwise a man the game makes at that age, from the drawn man's club, as the other
 * clubs fill a place from abroad. They sign without a fee, at wages the club pays (E: a man at that level is no wage
 * problem). */
function freeAgents(D, c) {
  const lv = squadOf(D, c).filter((p) => p.role !== 'GK').map((p) => p.level).sort((a, b) => b - a), hi = lv[13] ?? lv.at(-1) ?? 0.7, lo = lv[20] ?? lv.at(-1) - 0.05;
  const T = taken(c), keep = [], seen = new Set(), used = madeNames(D, c);
  const cand = D.players.filter((p) => p.league !== c.league && !T.has(p.id) && knownAge(p) && p.age + c.idx + 1 >= 21 && p.age + c.idx + 1 <= 33 && endsAt(D, c, p.id, c.idx) && dice(c, `free:${c.idx}:${p.id}`) < 0.4)
    .map((p) => ({ p, l: levelOf(D, c, p.id), k: G.classOf(p), u: dice(c, `fa:${c.idx}:${p.id}`) }))
    .filter(({ l, k }) => l <= hi && l >= (k === 'gk' ? lo - 0.05 : lo)).sort((a, b) => a.u - b.u);
  const A0 = cached(D, `fa0:${c.league}:${c.seed}`, () => {
    const by = {};
    for (const p of D.players) if (p.league !== c.league && knownAge(p) && p.age + 1 >= 21 && p.age + 1 <= 33 && endsAt(D, c, p.id, 0)) (by[G.classOf(p)] ??= []).push([p.age + 1, p.club]);
    return by;
  });
  // the share of the men of age a next season the pack still has abroad: its men that age now against at the start
  const N0 = cached(D, `fan:${c.league}`, () => { const n = {}; for (const p of D.players) if (p.league !== c.league && knownAge(p)) { const key = `${G.classOf(p)}:${p.age}`; n[key] = (n[key] ?? 0) + 1; } return n; });
  const have = (k, a) => Math.min(1, (N0[`${k}:${a - c.idx - 1}`] ?? 0) / Math.max(1, N0[`${k}:${a - 1}`] ?? 0));
  for (const k of Object.keys(COVER)) for (let j = 0; j < 2; j++) {
    const ages = A0[k] ?? [];
    if (!ages.length) continue;
    const [a, from] = ages[Math.floor(dice(c, `fage:${c.idx}:${k}:${j}`) * ages.length)];
    if (dice(c, `fmade:${c.idx}:${k}:${j}`) < have(k, a)) {
      const mine = cand.filter((y) => y.k === k && !seen.has(y.p.id)), d = (y) => Math.abs(y.p.age + c.idx + 1 - a);
      const x = mine.find((y) => d(y) <= 1) ?? mine.sort((y, z) => d(y) - d(z) || y.u - z.u)[0];
      if (x) { seen.add(x.p.id); keep.push(x); }
      continue;
    }
    const low = k === 'gk' ? lo - 0.05 : lo, m = madeMan(D, c, `fa:${c.seed}:${c.idx}:${k}:${j}`, { cls: k, age: a, j0: c.idx + 1, club: from, level: r3(low + Math.max(0, hi - low) * dice(c, `falv:${c.idx}:${k}:${j}`)), used });
    (c.made ??= []).push(m);
    D.byId.set(m.id, m);
    keep.push({ p: m, l: m.level, k });
  }
  return keep.sort((a, b) => b.l - a.l).map(({ p }) => ({ id: p.id, len: G.lengthDraw(p.age + c.idx + 1, dice(c, `falen:${c.idx}:${p.id}`)), from: p.club }));
}
const senior = (D, c, id, plus = 1) => (ageOf(c, who(D, id)) ?? 25) + plus >= 19;
/** The fewest senior men of each kind a squad can go into a season with before free agents are offered for that place
 * (E: a first choice and cover for every place in the usual shapes, two keepers). */
export const THIN = { gk: 2, cb: 3, fb: 3, cm: 4, w: 3, f: 2 };
/** The squad next season as things stand on the season-end screen: who stays, comes and goes. */
export function nextSquad(D, c) {
  const E = c.end;
  if (!E) return Object.keys(c.players).map(Number);
  const out = new Set([...E.ret.map((r) => r.id), ...E.deals.filter((d) => d.pick === 'go' || d.ok === false).map((d) => d.id), ...leavingNow(c)]);
  return [...Object.keys(c.players).map(Number).filter((id) => !out.has(id)), ...E.youth.filter((y) => y.pick === 'sign').map((y) => y.id), ...E.signed.filter((id) => !c.players[id])];
}
/** Senior men (19 and over next season, E) in that squad, the places short of senior men (thin), and whether free
 * agents are on offer: for every place while there are fewer than 20 seniors, else for the thin places. */
export function shortOf(D, c) {
  const ids = nextSquad(D, c), sen = ids.filter((id) => senior(D, c, id)), by = {};
  for (const id of sen) { const k = G.classOf(who(D, id)); by[k] = (by[k] ?? 0) + 1; }
  const thin = Object.keys(THIN).filter((k) => (by[k] ?? 0) < THIN[k]);
  return { seniors: sen.length, keepers: by.gk ?? 0, size: ids.length, thin, short: sen.length < 20 || thin.length > 0 };
}
/** Whether a free agent is on offer now: the squad is short of seniors, or of men in his place. */
export const offered = (D, c, id, S = shortOf(D, c)) => S.seniors < 20 || S.thin.includes(G.classOf(who(D, id))) || Boolean(c.tw && S.size < MARKET_SIZE);
/** Signs a free agent on offer, or (yes false) takes the signing back, until the season starts. */
export function sign(D, c, id, yes = true) {
  const E = c.end, n = Number(id);
  if (!E || !E.fa.some((f) => f.id === n)) return false;
  if (!yes) { const had = E.signed.includes(n); E.signed = E.signed.filter((x) => x !== n); return had; }
  if (E.signed.includes(n) || c.players[n] || !offered(D, c, n)) return false;
  E.signed.push(n);
  return true;
}
/** What the season's end brings, worked out once when the last match is played: the men back from loan,
 * development, retirements, the deals to decide, the academy's intake, free agents in case the squad runs short. */
function seasonEnd(D, c) {
  // the men on loan come back first, so their minutes there count for their development; then the deals: what a man
  // expected to play is judged by his place in the squad during the season
  const back = backFromLoan(D, c), ret = retiring(D, c), deals = dealsOf(D, c, ret);
  grow(D, c);
  const youth = intake(D, c);
  c.made = [...(c.made ?? []), ...youth];
  register(D, c);
  c.end = { idx: c.idx, ret, deals, youth: youth.map((m) => ({ id: m.id, pick: null })), fa: [], signed: [], back };
  c.end.fa = freeAgents(D, c);
  return c.end;
}
/** The cover by kind the assistant keeps (E: 23 men for two of each place in the usual shapes and a third keeper) and
 * the squad he fills to before the academy's youngsters (E). */
export const COVER = { gk: 3, cb: 4, fb: 4, cm: 5, w: 4, f: 3 };
export const FILL = 27;
/** With the transfer market open the assistant keeps fewer of the rest (E): the director can bring men for the places
 * short of cover, so a squad man whose deal ends goes once 19 men are sure and his place is not thin (with MARKET_SIZE:
 * 6.6 newcomers a season at a 27-man squad over 24 careers of ten seasons, against the dump's 11.7 at 28.7 used men). */
export const MARKET_FILL = 19;
/** With the market open free agents are on offer for any place while the squad is under 27 (E: real clubs use 24 to 33
 * men a season, P; a man or two from outside the big leagues a summer, P 1.6). */
export const MARKET_SIZE = 27;
/** The assistant's choices on the season-end screen, for a fast-forward and for what the coach left open. Contracts:
 * he offers the key men and the rotation a deal, then anyone whose place would be short of cover or whom the scouts
 * think could reach the eleven (the academy's bar), then the best of the
 * rest (by level, or the scouts' middle guess for the young, less a point a year past 29) up to FILL men. The academy:
 * the youngsters the scouts think could reach the eleven, best first, YOUTH.most at most, and any whose place would be
 * short of cover or while the squad would be short of COVER's 23 men (a club short of numbers promotes from its
 * academy: without it a top club's squad fell to 21 by the seventh summer, as its boys seldom reach its eleven). Then
 * free agents, the best worth first (the same point a year less past 29): for a thin place, then anyone while there are
 * fewer than 20 seniors. */
export function autoEnd(D, c, market = false) {
  const E = c.end;
  if (!E) return [];
  // the transfer market (market: the automatic coach of the checks and the fast-forward): he keeps his key men from
  // the sales the director would make unless they want the move, then asks for the places short of men
  if (market && c.tw) { const R = roles(D, c); for (const b of c.tw.bids.filter((x) => !x.done && x.dir === 'sell' && R[x.id] === 'key' && !x.wants)) if (c.tw.keeps < KEEPS) answerBid(D, c, b.id, 'keep'); }
  const said = [], lvl = (id) => levelOf(D, c, id);
  const sure = () => { const open = new Set([...E.deals.filter((d) => !d.pick).map((d) => d.id), ...E.youth.filter((y) => !y.pick).map((y) => y.id)]); return nextSquad(D, c).filter((id) => !open.has(id)); };
  const cover = (k) => sure().filter((id) => G.classOf(who(D, id)) === k).length;
  // a young man is worth what the scouts think he can reach, if that is more than he is now
  // past 29 a point a year less, for the years he has left (E)
  const memo = (f) => { const m = new Map(); return (id) => { let v = m.get(id); if (v == null) m.set(id, (v = f(id))); return v; }; };
  const worth = memo((id) => { const b = ceilingOf(D, c, id), age = devAge(c, who(D, id)) + 1; return Math.max(lvl(id), b ? (b[0] + b[1]) / 200 : 0) - 0.01 * Math.max(0, age - 29); });
  const rank = (d) => (d.role === 'key' ? 0 : d.role === 'rotation' ? 1 : 2);
  // the academy's bar: a young man the scouts think could reach the eleven is kept, as a youngster from the academy is
  const bar = 100 * xiNow(D, c, c.team) - YOUTH.bar, mid = memo((id) => { const b = ceilingOf(D, c, id); return b ? (b[0] + b[1]) / 2 : 0; });
  for (const d of E.deals.filter((x) => !x.pick).sort((a, b) => rank(a) - rank(b) || worth(b.id) - worth(a.id))) {
    const k = G.classOf(who(D, d.id)), mk = market && c.tw, want = rank(d) <= 1 || cover(k) < (mk ? THIN : COVER)[k] || mid(d.id) >= bar || sure().length < (mk ? MARKET_FILL : FILL);
    decide(D, c, d.id, want ? 'offer' : 'go');
    said.push(d);
  }
  if (market && c.tw) autoMarket(D, c);
  // the boys who reach the bar or fill a place short of cover first, then the best of the rest for numbers
  let n = E.youth.filter((y) => y.pick === 'sign').length;
  const size = Object.values(COVER).reduce((s, x) => s + x, 0);
  for (const numbers of [false, true]) for (const y of E.youth.filter((x) => !x.pick).sort((a, b) => mid(b.id) - mid(a.id))) {
    const need = mid(y.id) >= bar || cover(G.classOf(who(D, y.id))) < COVER[G.classOf(who(D, y.id))];
    if (!need && !numbers) continue;
    const want = n < (market && c.tw ? YOUTH.market : YOUTH.most) && (need || sure().length < size);
    youthPick(D, c, y.id, want ? 'sign' : 'go');
    if (want) n++;
    said.push(y);
  }
  // free agents, the best worth first (as above, a point a year less past 29): for a thin place first, then anyone
  // while there are fewer than 20 seniors
  for (const thinFirst of [true, false]) for (const f of [...E.fa].sort((a, b) => worth(b.id) - worth(a.id))) {
    const S = shortOf(D, c);
    if (!E.signed.includes(f.id) && (thinFirst ? S.thin.includes(G.classOf(who(D, f.id))) : S.seniors < 20 || (market && c.tw && S.size < MARKET_SIZE))) sign(D, c, f.id);
  }
  return said;
}
// ---------- the transfer market (stage 3b) ----------
// Two windows a season: the summer's, on the season-end screen until the next season starts, and January's (July's in
// the leagues that play a calendar year), about four weeks in the season. The coach is a head coach, not a director:
// he files requests (a place, a profile, an age, a priority) and the director brings real men of the pack within the
// budget; other clubs bid for his men and the director sells the ones the club can spare unless the coach keeps them;
// youngsters with few minutes go out on loan. The other clubs of the league buy, sell and promote boys among themselves
// and abroad. P: published or measured (the local Transfermarkt dump, s3b measure.py); F: fitted; E: our estimate.

/** The other clubs' summer (E unless said, set with s3b market.mjs against the dump's 14 long leagues, P: 11.7
 * newcomers a club-season with a third of the minutes, used squads of 24 to 33). size: the squad they keep to; leave:
 * the share of men out of contract who go; local: the chance a club looks in its own league first; sell, sellXi: the
 * chance a man is sold abroad in a summer, more for a man of the eleven under 29; budget: a summer's spending as a
 * share of the squad's value; boys: one academy boy a summer and the chance of a second (the dump's 2.0 debuts a
 * club-season, P); boyLv: their level against the squad's mean; adj: the most the newcomers make up for what the men
 * who stay gained or lost; rho, sd: each club's drift (points per game from one season to the next correlate as in
 * real top flights, P); pick: the spread of each signing about the level asked; band: how far a club's eleven may move
 * from its level at the start (plus its drift) before the club buys a man for it or sells its best young man there. */
export const OTHERS = { size: [22, 30], leave: 0.65, local: 0.45, sell: 0.06, sellXi: 0.1, budget: 0.12, boys: 0.5, boyLv: -0.06, adj: 0.06, rho: 0.8, sd: 0.003, pick: 0.01, band: 0.01 };
/** The coach's "keep him" calls a window (E): his word over the director's on a sale. */
export const KEEPS = 2;
/** Loans (E): men of 18 to 22 under a quarter of the minutes, behind the men who start in their place, go to a weaker
 * club abroad for a season; the director suggests three a summer, six out at most. */
export const LOAN = { ages: [18, 22], share: 0.25, most: 6, suggest: 3 };
/** Where a loan goes (E, the dump has no loan destinations): a club in the same part of the world as yours, or in the
 * league of his own country (a young Brazilian may go home on loan; an English one does not go to Saudi Arabia). The
 * parts: South America, North America, the Russian, the Saudi and the Japanese leagues each on their own, and Europe
 * for the rest. */
const PART = { Brasileirão: 'sam', 'Liga Profesional': 'sam', MLS: 'nam', 'Liga MX': 'nam', 'Russian Premier League': 'rus', 'Saudi Pro League': 'ksa', 'J1 League': 'jpn' };
const partOf = (league) => PART[league] ?? 'eur';
/** The parts whose clubs buy in every other (E): Europe's and the Saudi league's. */
const BUYERS = new Set(['eur', 'ksa']);
/** Each nationality's own leagues: a league's country is the nationality most of its men have. */
const homeLeagues = (D) => cached(D, 'homeLeagues', () => {
  const n = {}, out = {};
  for (const p of D.players) if (p.nat) { const m = (n[p.league] ??= {}); m[p.nat] = (m[p.nat] ?? 0) + 1; }
  for (const [league, m] of Object.entries(n)) { const nat = Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; (out[nat] ??= new Set()).add(league); }
  return out;
});
/** The men who start in each place in the usual shapes (E). */
const START = { gk: 1, cb: 2, fb: 2, cm: 3, w: 2, f: 1 };
/** Requests (E): three a window; the director brings 4, 3 or 2 names by priority, whose fees fit 60%, 35% or 20% of
 * what is left of the budget, and up to six more on asking. */
export const REQ = {
  most: 3, more: 6,
  pri: { high: { n: 4, w: 0.6, name: 'high' }, medium: { n: 3, w: 0.35, name: 'medium' }, low: { n: 2, w: 0.2, name: 'low' } },
  ages: { any: [17, 40, 'any age'], young: [17, 23, '23 or under'], prime: [24, 29, '24 to 29'], old: [30, 40, '30 or over'] },
};
/** The January window by league, month and day (P: the leagues' 2026/27 dates, footballtransfers.com Nov 2026 and
 * arsenal.com); the others 1 January to 1 February (E), and 1 July to 1 August in the calendar-year leagues (E). */
const TW = { 'Premier League': [101, 201], 'La Liga': [102, 202], 'Serie A': [102, 201], Bundesliga: [101, 201], 'Ligue 1': [101, 201], 'Saudi Pro League': [103, 131] };
/** A test hook: when an array, the other clubs' summers log their business here (careercheck's real targets). */
export const MARKET = { log: null };

// ---------- money, worth and level ----------
/** What a man the dump gives no value is worth at most: the median value of his league's valued men who played about
 * as much (P, the pack; all leagues' when his league has fewer than 20). Under 90 league minutes, less than a match:
 * the men with none (€1.8M in the Premier League, €1M in La Liga, Serie A and the Bundesliga, €0.25M to €0.9M
 * elsewhere). The pack gives no-value men a placeholder level from their club's valued men, its 5th percentile at 21
 * and under, 15th at 22-25, 25th from 26 (tools/players/world.py; 3,481 of its 3,593 have no minutes), and the fit at
 * such a level priced boys of 16 to 19 at big clubs at €40M to €97M (at the flat 25th, before 6 Dec). From 90 minutes,
 * the men in his band, 90 to 299, 300 to 899 or 900 and more (€20M, €25M and €25M in the Premier League): the 55 such
 * men are mostly ones the join with Transfermarkt missed, as Everton's Dibling (119 minutes) and Hackney (205), whom
 * the no-minutes cap priced at a tenth of what men who played as much are worth. */
const BANDS = [90, 300, 900];
const unrated = (D, league, min) => {
  const b = BANDS.filter((x) => (min ?? 0) >= x).length;
  return cached(D, `unrated:${league}:${b}`, () => {
    const inBand = (p) => (b ? p.min >= BANDS[b - 1] && (b === BANDS.length || p.min < BANDS[b]) : !(p.min > 0));
    const of = (lg) => D.players.filter((p) => p.value && inBand(p) && (lg == null || p.league === lg)).map((p) => p.value).sort((x, y) => x - y);
    const v = of(league), u = v.length >= 20 ? v : of(null);
    return u[Math.floor(u.length / 2)] ?? 0;
  });
};
/** A man's value at the career's start: Transfermarkt's (P, the local dump), else the fit (F, market.js), at most
 * unrated's. */
const value0 = (D, p) => p.value ?? Math.min(M.fitValue(p.level, baseAge(p), p.role, p.league), unrated(D, p.league, p.min));
/** A club's wealth: its pack squad's summed value. The budget and the wage band come from it. */
const wealthOf = (D, name) => cached(D, `W:${name}`, () => (D.club.get(name)?.squad ?? []).reduce((t, p) => t + value0(D, p), 0));
/** The coach's club's money: wealth, its rank in the league, the top of the wage band (wcap) and the budget in words.
 * In a second tier (c.div 2, the season the window works for) the club has tierMoney's share of its money, ranked
 * against the tier's clubs (v1.1 row 9). */
export function moneyOf(D, c) {
  const two = c.div === 2, clubs = two ? divsOf(D, c, c.league).t2 : topOf(D, c, c.league), W0 = wealthOf(D, c.club), rank = 1 + clubs.filter((x) => wealthOf(D, x) > W0).length;
  const W = two ? W0 * tierMoney(c, tNext(c)) : W0;
  return { W, rank, n: clubs.length, wcap: M.wageCap(W, D.club.get(c.club)?.squad.length || 28), word: M.budgetWord(rank, clubs.length), share: two ? tierMoney(c, tNext(c)) : 1 };
}
/** The season the market works for: on the season-end screen the next one (development has run), else this one. */
const tNext = (c) => (c.phase === 'season-end' ? c.idx + 1 : c.idx);
/** His level and age in that season. */
const dvAt = (D, c, id, t = tNext(c)) => c.players[id]?.dv ?? c.loans?.[id]?.ps.dv ?? dvOf(D, c, id, t);
const levelAt = (D, c, id, t = tNext(c)) => { const p = who(D, id); if (!p) return 0; const dv = dvAt(D, c, id, t); return dv ? G.levelNow(D, p, dv) : p.level; };
const ageAt = (c, p) => baseAge(p) + tNext(c);
/** What he is worth (F): the fit at his level, age and league in season t, with his own standing in the market (his
 * value against the fit in the dump, or for a man with no value unrated's cap) fading as market.js valueNow says. */
export function worthOf(D, c, id, t = tNext(c)) {
  const p = who(D, id);
  if (!p) return 0;
  const club = clubOf(D, c, id), lg = (club && D.club.get(club)?.league) || p.league;
  return M.valueNow({ value: value0(D, p), level0: p.level, age0: baseAge(p), role: p.role, league0: p.league, clip: p.value != null }, { level: levelAt(D, c, id, t), age: baseAge(p) + t, league: lg, t: t - (p.j0 ?? 0) });
}
/** Every club of the pack: league, wealth and its usual eleven's level (clubs abroad stay as the pack has them). */
const clubsAll = (D) => cached(D, 'clubsAll', () => { const list = D.clubs.map((x) => ({ name: x.name, league: x.league, W: wealthOf(D, x.name), xi: xiLevel(D, fromClub(D, x.name)) })); return { list, by: new Map(list.map((x) => [x.name, x])) }; });
const clubXi = (D, c, name) => (name === c.club ? xiNow(D, c, c.team) : c.others?.[name]?.lv ?? clubsAll(D).by.get(name)?.xi ?? 0);
const xiSet = (D, c, name) => { const t = c.others?.[name]?.team; return t ? new Set(xiIds(D, t).map(Number)) : cached(D, `xiset:${name}`, () => new Set(xiIds(D, fromClub(D, name)).map(Number))); };
export const budgetLeft = (T) => T.budget + T.income - T.spent;

// ---------- the windows ----------
/** The season's start as [year, month, day], from the league's own season count (stage 3c: a coach who moved clubs
 * is in another league's season, and MLS turns from a calendar year to July-to-May after 2027). */
const startNow = (c) => F.startOf(c.league, c.season?.yi ?? c.idx, LEAGUES[c.league]?.start ?? '2026-08-15');
const calYear = (c) => startNow(c)[1] < 6;
/** This season's mid-season window: its first and last day, and its name. */
export function midWindow(c) {
  const cal = calYear(c), [a, b] = cal ? [701, 801] : TW[c.league] ?? [101, 201], Y = startNow(c)[0] + (cal ? 0 : 1);
  const d = (md) => dayOf(Y, Math.floor(md / 100), md % 100);
  return { open: d(a), close: d(b), name: cal ? 'July' : 'January' };
}
export const windowName = (c, kind = c.tw?.kind) => (kind === 'mid' ? midWindow(c).name : calYear(c) ? 'close-season' : 'summer');
/** After each match: the mid-season window opens after the last match before its first day and closes after the last
 * match before its last day (a winter break over the whole window: it opens before the break and closes after). */
function windowTick(D, c, d0, next) {
  const w = midWindow(c);
  if (c.tw?.kind === 'mid' && c.tw.at !== d0 && (!next || next.day > w.close)) closeWindow(D, c);
  if (!c.tw && next && c.twDone !== c.idx && next.day >= w.open && d0 < w.close) openWindow(D, c, 'mid', d0);
}
/** Opens a window: the budget, the men who ask to leave, the bids for the coach's men, the summer's loan suggestions. */
export function openWindow(D, c, kind, day = c.day) {
  if (!c.others) othersInit(D, c);
  const mid = kind === 'mid', m = moneyOf(D, c), mw = mid ? midWindow(c) : null, close = mw?.close ?? null, soon = mid && day < mw.open;
  if (!mid) for (const [name, o] of Object.entries(c.others)) o.cash = Math.round(wealthOf(D, name) * OTHERS.budget);
  const T = (c.tw = { kind, s: c.idx, key: `${c.idx}:${kind}`, at: day, close, budget: Math.round(m.W * M.BUDGET[kind]), spent: 0, income: 0, reqs: [], bids: [], keeps: 0, loans: [], signed: [], sold: [], no: {} });
  // the continental cups' prize money earned while no window was open (ccPay) comes to this window
  const won = c.prize ?? 0;
  if (won) { T.income += won; c.prize = 0; }
  asksToLeave(D, c);
  T.bids = bidsFor(D, c);
  if (!mid) T.loans = loanPicks(D, c);
  const bits = [won && `${M.euros(won)} of continental prize money`, T.bids.length && `${plural(T.bids.length, 'bid')} for your men (${names(D, T.bids.map((b) => b.id))})`, T.loans.length && `the director would loan out ${names(D, T.loans.map((L) => L.id))}`].filter(Boolean);
  event(c, `The ${windowName(c, kind)} transfer window ${soon ? `opens ${dateText(mw.open)} and runs until ${dateText(close)}` : `is open${mid ? ` until ${dateText(close)}` : ' until the season starts'}`}.`, `Your budget: ${M.euros(T.budget)}, ${m.word}, plus what the club makes from sales. ${bits.length ? `${cap(bits.join('; '))}. ` : ''}Ask the director for up to ${REQ.most} players ${mid ? 'on the club page' : "on the season's page"}${soon ? ': his deals go through on its first day, before your next match' : ''}.`, day);
  // the page opens the window's card from this news while the window is open
  c.inbox[0].tw = T.key;
  return T;
}
/** Closes the window: the bids nobody answered go the director's way, the summer's loans go, the business is told. */
function closeWindow(D, c) {
  const T = c.tw;
  if (!T) return null;
  for (const b of T.bids.filter((x) => !x.done)) {
    Object.assign(b, { done: true, pick: b.dir, auto: true });
    if (!c.players[b.id]) continue;
    if (b.dir === 'sell') sellTo(D, c, b);
    else if (b.wants) shift(c, b.id, -0.05, `the club turned down ${b.club}'s offer for him, a move he wanted`);
  }
  if (T.kind === 'summer') for (const L of T.loans) if (L.pick !== 'keep' && c.players[L.id]) lend(c, L);
  directorFills(D, c);
  c.tw = null;
  if (T.kind === 'mid') {
    c.twDone = c.idx;
    const nm = (id) => surname(who(D, id)?.name ?? '');
    const io = [T.signed.length && `in: ${T.signed.map((x) => `${nm(x.id)} (${x.free ? 'free' : M.euros(x.fee)})`).join(', ')}`, T.sold.length && `out: ${T.sold.map((x) => `${nm(x.id)} to ${x.club} (${M.euros(x.fee)})`).join(', ')}`].filter(Boolean);
    event(c, `The ${windowName(c, 'mid')} window ${T.close != null && c.day < T.close ? `closes ${dateText(T.close)}, before your next match` : 'has closed'}.`, io.length ? `${cap(io.join('; '))}.` : 'No business for you this time.');
  }
  return T;
}
/** The director's own business as a window closes (E): a place the window's sales left short of men at the level of
 * your eleven (fewer within three points of it than start there in the usual shapes), and that you did not ask for, he
 * fills himself, as the automatic coach does: of the men likelier to come than not, the one nearest the level the
 * club's money pays for, within what is left of the budget, six tries at most. A director replaces the men he sells
 * (v1 QA: Chelsea sold 7 men, João Pedro for EUR 135M, after one request, and free agents filled the gaps). */
function directorFills(D, c) {
  const T = c.tw;
  if (!T?.sold.length) return;
  const our = xiNow(D, c, c.team), base = clubsAll(D).by.get(c.club)?.xi ?? our, by = {};
  for (const id of nextSquad(D, c)) (by[G.classOf(who(D, id))] ??= []).push(levelAt(D, c, id));
  const asked = new Set(T.reqs.map((r) => r.cls)), sold = new Set(T.sold.map((x) => G.classOf(who(D, x.id))));
  for (const cls of Object.keys(START)) {
    if (!sold.has(cls) || asked.has(cls) || (by[cls] ?? []).filter((l) => l >= our - 0.03).length >= START[cls]) continue;
    const r = { cls, prof: null, age: 'any', pri: 'high', names: [], pool: [], out: [], pass: 0, no: {}, why: {}, done: null, director: true };
    r.pool = candidates(D, c, r, T.reqs.length);
    const k = T.reqs.push(r) - 1, ok = r.pool.filter((x) => (prospect(D, c, x)?.come.P ?? 0) >= 0.5);
    ok.sort((x, y) => Math.abs(levelAt(D, c, x) - base) - Math.abs(levelAt(D, c, y) - base));
    for (const id of ok.slice(0, 6)) { r.names = [id]; if (signName(D, c, k, id).ok) break; }
  }
}
/** The men who leave when the window closes as things stand: loans not called off, sales the director will make. */
export const leavingNow = (c) => [...(c.tw?.loans ?? []).filter((L) => L.pick !== 'keep').map((L) => L.id), ...(c.tw?.bids ?? []).filter((b) => !b.done && b.dir === 'sell').map((b) => b.id)];

// ---------- the coach's men: asks to leave, bids, sales, loans ----------
/** Men unhappy with their minutes ask to leave (E: trust under .4 and under 60% of the minutes their place expects in
 * the matches they were fit for, five or more): clubs bid for them more and the director takes a fair offer. */
function asksToLeave(D, c) {
  const R = roles(D, c), n = ourPlayed(c), T = c.tw, mid = T.kind === 'mid', ret = new Set((c.end?.ret ?? []).map((r) => r.id));
  for (const [id, ps] of Object.entries(c.players)) {
    const role = R[id], was = ps.ask;
    // a man signed in this season's January window gives it until the next season before he asks (E: as bidsFor)
    const jan = !mid && ps.from != null && ps.j === c.idx;
    if (!role || role === 'backup' || jan || ps.j > c.idx || ret.has(Number(id)) || ps.until == null || ps.until < c.idx + (mid ? 0 : 1)) { ps.ask = null; continue; }
    const k = fitPlayed(c, ps);
    ps.ask = ps.trust < 0.4 && k >= 5 && fitShare(c, ps) / ROLES[role].share < 0.6 ? T.key : null;
    if (ps.ask && !was) event(c, `${who(D, id).name} asks to leave.`, `Trust in you: ${trustWord(ps.trust)}; ${num(ps.min)} minutes ${k < n ? `in the ${k} matches he was fit for` : 'this season'}, where a ${ROLES[role].name} ${ROLES[role].says}. Clubs are likelier to bid for him, and the director takes a fair offer.`);
  }
}
/** Other clubs' bids (E). A man under contract past the window draws one in a summer 15% of the time: half as much
 * again at 21 to 28, half as much from 31, a third more when he is better than your eleven's mean, two and a half
 * times when he asked to leave, twice for a man of 24 or more the club can spare (a squad man or a backup: the
 * director offers him around), a third as often in January. The bidder is a club of the league (not in January) or
 * abroad whose eleven is within three points of him, whose budget for the window covers the fee (as yours: 12% of its
 * squad's value a summer, 4% in January) and, for a man as good as your eleven, with at least 70% of your club's
 * wealth; from another part of the world (PART) only a European or a Saudi club, as they buy everywhere, unless he is
 * 29 or more or it is his own country's league. The fee is 85% to 140% of fair (his worth for his years left and his
 * place). He wants the move when the bidder is a step up, when he gets under 70% of the minutes his place expects in
 * the matches he was fit for, or when the bidder is half again as rich. The director sells a man outside the eleven
 * and the rotation at a fair fee, anyone at half again his worth (not a man of the eleven in January: no club sells
 * its eleven then), and a man who asked to leave at 80% of fair; he keeps the rest. */
/** The summer after the coach's club goes down (v1.1 row 9, E: set so his relegated club comes back up about as often as
 * the research's relegated clubs, 28% within a season; the research has no exodus figures). */
export const DROP = { bid: 3 };
function bidsFor(D, c) {
  const T = c.tw, mid = T.kind === 'mid', R = roles(D, c), our = xiNow(D, c, c.team), W = wealthOf(D, c.club), ret = new Set((c.end?.ret ?? []).map((r) => r.id)), out = [];
  const part = partOf(c.league), homes = homeLeagues(D), all = clubsAll(D).list.filter((x) => x.name !== c.club && (x.league !== c.league || (!mid && c.others?.[x.name]))).map((x) => ({ ...x, home: x.league === c.league, near: partOf(x.league) === part || BUYERS.has(partOf(x.league)), lv: clubXi(D, c, x.name) }));
  for (const [id, ps] of Object.entries(c.players)) {
    const k = Number(id), p = who(D, k);
    if (!p || ret.has(k) || ps.j > c.idx || ps.until == null || ps.until < c.idx + (mid ? 0 : 1) || (ps.inj && ps.inj.until > c.day + 60)) continue;
    const age = ageAt(c, p), lv = levelAt(D, c, k), role = R[id] ?? 'squad';
    const spare = (role === 'squad' || role === 'backup') && age >= 24;
    // a man signed in this season's January window (E): clubs bid for him a third as often that summer and the director
    // keeps him, as the club bought him to play (v1 QA: Singo, bought for EUR 13M in January with his deal running out,
    // went for EUR 35M that summer)
    const jan = !mid && ps.from != null && ps.j === c.idx;
    // the summer after a drop to the second tier (v1.1 row 9): the men of the eleven's level draw DROP.bid times the
    // bids, want the move and go at 80% of fair (relegation clauses), as the world's relegated clubs lose LIFT.down
    const drop = !mid && c.div === 2 && c.downAt === c.idx + 1 && lv >= our - 0.05;
    const P = 0.15 * (age >= 21 && age <= 28 ? 1.5 : age >= 31 ? 0.5 : 1) * (lv > our ? 1.3 : lv < our - 0.05 ? 0.6 : 1) * (ps.ask ? 2.5 : spare ? 2 : 1) * (mid ? 0.3 : 1) * (jan ? 1 / 3 : 1) * (drop ? DROP.bid : 1);
    if (dice(c, `bid:${T.key}:${k}`) >= P) continue;
    const worth = worthOf(D, c, k), fair = worth * M.leftShare(ps.until - c.idx, mid) * M.PREMIUM[role], fee = Math.round(fair * (0.85 + 0.55 * dice(c, `bidfee:${T.key}:${k}`)));
    const mine = homes[p.nat], can = all.filter((x) => (x.near || age >= 29 || mine?.has(x.league)) && (lv < our || x.W >= 0.7 * W) && Math.abs(x.lv - lv) <= 0.03 && fee <= M.BUDGET[T.kind] * x.W), home = can.filter((x) => x.home), away = can.filter((x) => !x.home);
    const from = home.length && (!away.length || dice(c, `bidhome:${T.key}:${k}`) < 0.5) ? home : away;
    if (!from.length) continue;
    const b = from[Math.floor(dice(c, `bidder:${T.key}:${k}`) * from.length)], got = role === 'backup' ? 1 : fitShare(c, ps) / ROLES[role].share;
    const wants = b.lv > our + 0.01 ? `${b.name} are a step up` : drop ? `he will not play in the second tier` : got < 0.7 ? 'he is not playing enough here' : b.W > 1.5 * W ? `${b.name} can pay him more` : null;
    const [dir, why] = mid && role === 'key' && !ps.ask ? ['keep', 'he is in your eleven and the season is on']
      : drop && fee >= 0.8 * fair ? ['sell', 'his contract lets him go for this fee now the club is down']
      : jan && !ps.ask && fee < 1.5 * worth ? ['keep', 'he only joined in January: the club bought him to play']
      : role !== 'key' && role !== 'rotation' && fee >= 0.9 * fair ? ['sell', `he is a ${ROLES[role].name} here and the fee is fair`]
      : fee >= 1.5 * worth ? ['sell', 'the fee is well above his worth, too good to turn down']
        : ps.ask && fee >= 0.8 * fair ? ['sell', `he asked to leave and the fee ${fee >= fair ? 'meets' : 'is near'} his price`]
          : ['keep', role === 'key' || role === 'rotation' ? `he is a ${ROLES[role].name} for you` : 'the fee is too low for him'];
    out.push({ id: k, club: b.name, league: b.league, fee, fair: Math.round(fair), worth: Math.round(worth), left: ps.until - c.idx, role, wants, dir, why, pick: null, done: false });
  }
  return out;
}
/** The coach's answer on a bid: 'sell' or 'keep'. Keeping a man the director would sell takes one of the window's
 * KEEPS calls; a man kept from a move he wanted loses trust, with the cause on his card. */
export function answerBid(D, c, id, pick) {
  const T = c.tw, n = Number(id), b = T?.bids.find((x) => x.id === n && !x.done);
  if (!b || (pick !== 'sell' && pick !== 'keep') || !c.players[n] || (T.kind === 'mid' && c.live)) return false;
  if (pick === 'keep' && b.dir === 'sell') { if (T.keeps >= KEEPS) return false; T.keeps++; }
  Object.assign(b, { pick, done: true });
  if (pick === 'sell') sellTo(D, c, b);
  else if (b.wants) shift(c, n, -0.08, `you kept him from the move to ${b.club} he wanted (${b.wants})`);
  return true;
}
/** A man leaves the coach's squad: every list that holds him lets go. */
function dropOurs(c, n) {
  n = Number(n);
  delete c.players[n];
  for (const [l, id] of Object.entries(c.team.slots)) if (Number(id) === n) delete c.team.slots[l];
  c.team.bench = c.team.bench.map((id) => (Number(id) === n ? null : id));
  c.promises = (c.promises ?? []).filter((pr) => Number(pr.id) !== n);
  c.rest = (c.rest ?? []).filter((x) => Number(x) !== n);
}
/** In the season the assistant fills the places on the team sheet a move left empty, from the fit men. */
const refill = (D, c) => { const pool = squadOf(D, c).filter((p) => !c.players[p.id]?.inj); fillSlots(D, c.team, pool); fillBench(D, c.team, pool); };
/** He goes: to a club of the league (it holds him from now on, with his development so far) or abroad. */
function sellTo(D, c, b) {
  const T = c.tw, n = b.id, p = who(D, n), ps = c.players[n], o = c.others?.[b.club];
  if (!ps) return false;
  if (o) {
    (c.carry ??= {})[n] = { dv: ps.dv, t: tNext(c) };
    o.sq.push([n, r3(levelAt(D, c, n))]);
    o.u[n] = c.idx + G.lengthDraw(ageAt(c, p), dice(c, `sellen:${n}:${c.idx}`));
    o.cash = (o.cash ?? 0) - b.fee;
  } else (c.abroad ??= {})[n] = b.club;
  dropOurs(c, n);
  ROSTER.delete(c.others ?? {});
  T.income += b.fee;
  T.sold.push({ id: n, club: b.club, fee: b.fee });
  c.gone = [...(c.gone ?? []), { id: n, name: p.name, why: `sold to ${b.club} for ${M.euros(b.fee)}`, s: c.idx }].slice(-80);
  if (T.kind === 'mid') refill(D, c);
  // who decided: the coach, with the director's view or against it, or the director as the window closed
  const by = b.auto ? 'The director sold him' : b.dir === 'sell' ? 'You let him go, as the director would have' : 'You let him go; the director would have kept him';
  event(c, `${p.name} joins ${b.club} for ${M.euros(b.fee)}.`, `${by}: ${b.why}.`);
  return true;
}
/** The summer's loan suggestions (E): men of 18 to 22 under contract for two more seasons who played under a quarter
 * of the minutes and sit behind the men who start in their place, best first; each to a club abroad whose eleven is
 * weaker than yours and about his level, in your part of the world or his own country (PART). His minutes there: 40%
 * of a season, six points more for each level point he is past their eleven, give or take a third, 5% to 85% (the
 * dump's loans: 947 minutes on average, P). */
function loanPicks(D, c) {
  const T = c.tw, ret = new Set((c.end?.ret ?? []).map((r) => r.id)), bid = new Set(T.bids.map((b) => b.id)), our = xiNow(D, c, c.team);
  const room = Math.min(LOAN.suggest, LOAN.most - Object.keys(c.loans ?? {}).length);
  if (room <= 0) return [];
  const sq = Object.keys(c.players).map(Number), lv = new Map(sq.map((id) => [id, levelAt(D, c, id)])), cls = new Map(sq.map((id) => [id, G.classOf(who(D, id))]));
  const fits = (id) => { const ps = c.players[id], a = ageAt(c, who(D, id)); return !ret.has(id) && !bid.has(id) && !ps.inj && ps.j <= c.idx && a >= LOAN.ages[0] && a <= LOAN.ages[1] && shareOf(c, ps) < LOAN.share && ps.until >= c.idx + 2 && sq.filter((x) => x !== id && cls.get(x) === cls.get(id) && lv.get(x) > lv.get(id)).length >= START[cls.get(id)]; };
  const part = partOf(c.league), home = homeLeagues(D), away = clubsAll(D).list.filter((x) => x.league !== c.league && x.xi < our - 0.03);
  return sq.filter(fits).sort((a, b) => lv.get(b) - lv.get(a)).slice(0, room).map((id) => {
    const l = lv.get(id), mine = home[who(D, id).nat], to = away.filter((x) => (partOf(x.league) === part || mine?.has(x.league)) && x.xi >= l - 0.01 && x.xi <= l + 0.05);
    if (!to.length) return null;
    const x = to[Math.floor(dice(c, `loanto:${c.idx}:${id}`) * to.length)];
    const min = Math.min(3060, Math.round(3060 * clip(0.4 + 6 * (l - x.xi), 0.05, 0.85) * Math.exp(0.35 * luck(c, `loanmin:${c.idx}:${id}`))));
    return { id, club: x.name, league: x.league, min, pick: null };
  }).filter(Boolean);
}
/** The coach's answer on a loan: 'loan' or 'keep' (until the season starts). */
export function loanPick(D, c, id, pick) {
  const L = c.tw?.loans.find((x) => x.id === Number(id));
  if (!L || (pick !== 'loan' && pick !== 'keep') || !c.players[L.id]) return false;
  L.pick = pick;
  return true;
}
function lend(c, L) {
  const ps = c.players[L.id];
  if (!ps) return;
  dropOurs(c, L.id);
  (c.loans ??= {})[L.id] = { ps, club: L.club, league: L.league, s: c.idx + 1, min: L.min };
}
/** Loans that ran this season come back: his minutes there count for his development. */
function backFromLoan(D, c) {
  const back = [];
  for (const [id, L] of Object.entries(c.loans ?? {})) {
    if (L.s > c.idx) continue;
    const ps = L.ps;
    Object.assign(ps, { pm: ps.min, min: L.min, apps: 0, goals: 0, fam: [...ps.m0], loan: { club: L.club, min: L.min, s: L.s }, deb: ps.deb && !L.min });
    c.players[id] = ps;
    delete c.loans[id];
    back.push(Number(id));
  }
  return back;
}

// ---------- requests: the coach asks, the director brings names ----------
/** The deal for a man now: his club (in your league or not), level, worth, whether he is free (out of contract and
 * leaving: summer only), the seasons left on his deal after this one, his place at his club and the fee it asks. */
function dealOf(D, c, n, T = c.tw) {
  const p = who(D, n), club = clubOf(D, c, n), o = club ? c.others?.[club] : null, mid = T.kind === 'mid', idx = c.idx, lv = levelAt(D, c, n), worth = worthOf(D, c, n);
  let free, left;
  if (o) {
    const u = o.u[n] ?? idx;
    free = !mid && u <= idx && dice(c, `oleave:${idx + 1}:${n}`) < OTHERS.leave;
    left = u > idx ? u - idx : mid ? 0 : G.lengthDraw(ageAt(c, p), dice(c, `olen:${n}:${idx + 1}`));
  } else {
    free = !mid && endsAt(D, c, n, idx) && dice(c, `free:${idx}:${n}`) < 0.4;
    left = contractEnd(D, c, n, idx + (mid ? 0 : 1)) - idx;
  }
  const role = club && xiSet(D, c, club).has(n) ? 'key' : lv >= clubXi(D, c, club) - 0.03 ? 'rotation' : 'squad';
  return { club, home: Boolean(o), lv, worth, wage: M.wageOf(lv, p.role, c.league), free, left, role, fee: free ? 0 : Math.round(M.priceOf(worth, left, role, luck(c, `fee:${T.key}:${n}`), mid)) };
}
/** The minutes he could expect here, from how many of your men next season in his place are better. */
function minsHere(D, c, n, by = null) {
  const p = who(D, n), k = G.classOf(p), l = levelAt(D, c, n);
  const ahead = (by ?? nextSquad(D, c).map((id) => [G.classOf(who(D, id)), levelAt(D, c, id), Number(id)])).filter(([x, lv, id]) => x === k && lv > l && id !== n).length;
  return k === 'gk' ? (ahead ? 'behind' : 'start') : ahead < START[k] ? 'start' : ahead < 2 * START[k] ? 'rotate' : 'behind';
}
const comeOf = (D, c, n, d, mins, our = xiNow(D, c, c.team)) => { const p = who(D, n); return M.wouldCome({ gap: 100 * (our - clubXi(D, c, d.club)), over: 100 * (d.lv - our), mins, age: knownAge(p) ? ageAt(c, p) : null, wage: M.wageWord(d.wage, moneyOf(D, c).wcap), free: d.free, club: d.club ?? 'his club' }); };
/** The pack's men by class. */
const byClass = (D) => cached(D, 'byClass', () => { const by = Object.fromEntries(Object.keys(START).map((k) => [k, []])); for (const p of D.players) by[G.classOf(p)].push(p); return by; });
/** The director's long list for a request: men of the place asked with a Transfermarkt value or made by the game (the
 * dump gives the other real men only their club's placeholder level, most with no minutes: unrated; a made man's level
 * is the game's own, and the made men of the league's clubs are the only cohort newer than the pack's: without them
 * the young names ran out from the fourth season, the coach's asks for a young man fell back to any age and his
 * requests went from 24.5 in seasons 1-3 to 29.5 in seasons 7-9, 20 seeds), in the age band, at least as good as your
 * 18th man (a youngster four points under), whose fee fits the priority's share of the budget left, whose wages are
 * not out of reach and who would not be unlikely to come (a chance of .3 at least: he brings men the club can get);
 * in January no man of another club's eleven (no club sells one then, signName); one a club. Best first by level (a
 * point less a year past 29, as the assistant weighs men), the profile, a scout's eye and whether he would come. */
function candidates(D, c, r, k) {
  const T = c.tw, [a0, a1] = REQ.ages[r.age], most = REQ.pri[r.pri].w * budgetLeft(T), wcap = moneyOf(D, c).wcap, our = xiNow(D, c, c.team), mid = T.kind === 'mid';
  const skip = new Set([...Object.keys(c.players), ...Object.keys(c.loans ?? {}), ...Object.keys(c.abroad ?? {}), ...Object.keys(T.no)].map(Number).concat(c.retired ?? [], (c.gone ?? []).map((g) => g.id), c.end?.signed ?? [], (c.end?.fa ?? []).map((f) => f.id), (c.end?.youth ?? []).map((y) => y.id), T.reqs.flatMap((x) => x.pool)));
  const by = nextSquad(D, c).map((id) => [G.classOf(who(D, id)), levelAt(D, c, id), Number(id)]), lvs = by.map((x) => x[1]).sort((a, b) => b - a);
  const floor = (lvs[17] ?? lvs.at(-1) ?? 0) - (r.age === 'young' ? 0.04 : 0.01);
  const held = new Set(Object.values(c.others ?? {}).flatMap((o) => o.sq.map(([id]) => Number(id))));
  const men = [...held].map((id) => who(D, id)).filter((p) => p && G.classOf(p) === r.cls).concat(byClass(D)[r.cls].filter((p) => p.league !== c.league && !held.has(p.id)));
  const best = new Map();
  for (const p of men) {
    if (skip.has(p.id) || (!p.value && !p.made)) continue;
    const a = ageAt(c, p);
    if (a < a0 || a > a1) continue;
    const lv = levelAt(D, c, p.id);
    if (lv < floor) continue;
    const d = dealOf(D, c, p.id);
    if (!d.club || d.fee > most || M.wageWord(d.wage, wcap) === 'out' || (mid && d.role === 'key' && !d.free)) continue;
    const come = comeOf(D, c, p.id, d, minsHere(D, c, p.id, by), our);
    if (come.P < 0.3) continue;
    const at = G.attrsNow(D, p, dvAt(D, c, p.id)), get = (x) => at[D.attrs.indexOf(x)];
    const score = 100 * lv - Math.max(0, a - 29) + 3 * M.profileFit(r.cls, r.prof, get, p.tend) + 1.5 * luck(c, `req:${T.key}:${k}:${p.id}`) + 4 * come.P;
    if (!best.has(d.club) || best.get(d.club).score < score) best.set(d.club, { id: p.id, d, score });
  }
  return [...best.values()].sort((x, y) => y.score - x.score).map((x) => x.id);
}
/** Files a request: a place (gk, cb, fb, cm, w, f), a profile of market.js PROFILES, an age band of REQ.ages and a
 * priority; the director answers at once with names. */
export function fileRequest(D, c, { cls, prof, age = 'any', pri = 'medium' } = {}) {
  const T = c.tw;
  if (!T || T.reqs.length >= REQ.most || !START[cls] || !REQ.ages[age] || !REQ.pri[pri] || (T.kind === 'mid' && c.live)) return null;
  const P = M.PROFILES[cls], r = { cls, prof: P.some((x) => x[0] === prof) ? prof : P[0][0], age, pri, names: [], pool: [], out: [], pass: 0, no: {}, why: {}, done: null };
  r.pool = candidates(D, c, r, T.reqs.length).slice(0, REQ.pri[pri].n + REQ.more);
  r.names = r.pool.slice(0, REQ.pri[pri].n);
  T.reqs.push(r);
  return r;
}
/** Takes back a request nothing was signed from, to file another. */
export function cancelRequest(c, k) {
  const r = c.tw?.reqs[k];
  if (!r || r.done != null) return false;
  c.tw.reqs.splice(k, 1);
  return true;
}
/** Another name in place of one the coach does not want, from the director's long list (REQ.more at most). */
export function anotherName(D, c, k, id) {
  const T = c.tw, r = T?.reqs[k], n = Number(id), i = r ? r.names.indexOf(n) : -1;
  if (!r || r.done != null || i < 0 || r.pass >= REQ.more) return false;
  const next = r.pool.find((x) => !r.names.includes(x) && !r.out.includes(x) && !T.no[x] && !c.players[x]);
  if (next == null) return false;
  r.names[i] = next;
  r.out.push(n);
  r.pass++;
  return true;
}
const SELLER = { key: 'in their eleven', rotation: 'in and out of their eleven', squad: 'mostly on their bench' };
/** A name as the coach sees him: place, age, the scouts' band, how he plays, last season, contract, price, wages and
 * whether he would come, and why. */
export function prospect(D, c, id) {
  const n = Number(id), p = who(D, n), T = c.tw;
  if (!p || !T) return null;
  const d = dealOf(D, c, n), k = G.classOf(p), at = G.attrsNow(D, p, dvAt(D, c, n)), get = (x) => at[D.attrs.indexOf(x)], mins = minsHere(D, c, n), mid = T.kind === 'mid';
  const last = c.idx === 0 && mid && !p.made ? `${num(p.last ?? p.min ?? 0)} league minutes in 2025/26` : `${d.free ? 'was ' : ''}${SELLER[d.role]} this season`;
  const contract = d.free ? 'out of contract' : mid ? (d.left <= 0 ? 'his deal ends this summer' : `his deal runs ${plural(d.left, 'more season')} after this one`) : `${plural(d.left, 'season')} left on his deal`;
  return {
    id: n, name: p.name, club: d.club, home: d.home, pos: posName(p), age: ageText(c, p, tNext(c) - c.idx), band: M.scoutBand(d.lv, !d.home, luck(c, `sb:${n}`)),
    plays: M.playWords(k, get, p.tend), last, contract, fee: d.fee, price: d.free ? 'a free transfer' : `${M.euros(d.fee)}, ${M.priceWord(d.fee, d.worth)}`, worth: d.worth,
    wage: M.wageWord(d.wage, moneyOf(D, c).wcap), mins, come: comeOf(D, c, n, d, mins), role: d.role, free: d.free, made: Boolean(p.made),
  };
}
/** The coach picks a name. The seller (a man of its eleven is not for sale in January, nor three times in ten in the
 * summer, E), the budget and the man (wouldCome's chance) answer, with the causes; a no is final for the window. */
export function signName(D, c, k, id) {
  const T = c.tw, r = T?.reqs[k], n = Number(id);
  if (!r || r.done != null || !r.names.includes(n) || T.no[n] || c.players[n] || (T.kind === 'mid' && c.live)) return { ok: false, why: '' };
  const p = who(D, n), d = dealOf(D, c, n), mid = T.kind === 'mid';
  const no = (why) => { T.no[n] = why; r.no[n] = why; return { ok: false, why }; };
  if (d.role === 'key' && !d.free && (mid || dice(c, `sell:${T.key}:${n}`) < 0.3)) return no(`${d.club} will not sell: he is in their eleven${mid ? ' and the season is on' : ''}.`);
  if (d.fee > budgetLeft(T)) return no(`The fee (${M.euros(d.fee)}) is more than the ${M.euros(budgetLeft(T))} left in your budget.`);
  const come = comeOf(D, c, n, d, minsHere(D, c, n));
  if (dice(c, `come:${T.key}:${n}`) >= come.P) return no(`He said no${come.con.length ? `: ${come.con.join(' and ')}` : ', for reasons of his own'}.`);
  const s = mid ? c.idx : c.idx + 1, len = G.lengthDraw(ageAt(c, p), dice(c, `slen:${n}:${s}`));
  if (d.home) dropFrom(D, c, d.club, n, d.fee);
  if (c.abroad) delete c.abroad[n];
  c.players[n] = newPlayer(D, n, c.day, c, { j: s, until: c.idx + len, dv: dvOf(D, c, n, s), pm: null });
  if (mid) c.players[n].from = c.day; // the matches he was fit for this season count from his first day
  T.spent += d.fee;
  T.signed.push({ id: n, club: d.club, fee: d.fee, free: d.free });
  r.done = n;
  const seller = d.free ? `he was out of contract at ${d.club}` : `${d.club} sold: he was ${SELLER[d.role]} with ${d.left > 0 ? `${plural(d.left, 'season')} left` : 'his deal running out'}, and ${M.euros(d.fee)} is ${M.priceWord(d.fee, d.worth)}`;
  const lead = r.director ? `After the window's sales you were short of a ${G.CLASS_NAME[r.cls]} at your eleven's level, so the director filled the place himself. ` : '';
  const why = `${lead}Signs ${mid ? `for the rest of this season and ${plural(len, 'more season')}` : `for ${plural(len, 'season')}`}. ${cap([seller, ...come.pro.filter((x) => !(d.free && x.includes('out of contract')))].join('; '))}${come.con.length ? `, though ${come.con.join(' and ')}` : ''}. ${M.euros(budgetLeft(T))} of your budget left.`;
  r.why[n] = why;
  if (mid) refill(D, c);
  event(c, `${r.director ? `The director signs ${p.name}` : `${p.name} signs for you`}${d.free ? ' on a free transfer' : ` from ${d.club} for ${M.euros(d.fee)}`}.`, why);
  return { ok: true, why };
}
/** A man the coach signs from a club of the league leaves its squad and its eleven; its manager fills the place now
 * and replaces him in the summer. */
function dropFrom(D, c, name, n, fee) {
  const o = c.others?.[name];
  if (!o) return;
  const row = o.sq.find(([id]) => Number(id) === n), t = o.team ?? fromClub(D, name), inXi = xiIds(D, t).map(Number).includes(n);
  o.sq = o.sq.filter(([id]) => Number(id) !== n);
  (o.holes ??= []).push([row?.[1] ?? r3(levelAt(D, c, n)), G.classOf(who(D, n)), inXi]);
  delete o.u[n];
  o.cash = (o.cash ?? 0) + fee;
  for (const [l, id] of Object.entries(t.slots)) if (Number(id) === n) delete t.slots[l];
  t.bench = t.bench.map((id) => (Number(id) === n ? null : id));
  ROSTER.delete(c.others);
  const views = o.sq.map(([id]) => viewOf(D, c, id)).filter(Boolean);
  fillSlots(D, t, views);
  fillBench(D, t, views);
  o.team = t;
  o.lv = r4(xiNow(D, c, t));
}
/** The automatic coach's requests (the checks and the fast-forward, E): first the places with fewer men near his
 * eleven's level than start there (high priority, any age), then those short of cover while the squad is under 28
 * (medium, a man of 23 or under first, any age if the director has none; in January only places under the thin mark,
 * and none on a squad of 30 or more: the cut to 30 comes only with the next season),
 * three at most; of the names who would more likely come than not he signs the one nearest the level the place wants
 * (for a starter the level of the club's eleven when the career began, the level its money pays for, as the other
 * clubs keep theirs; three points under it for cover; E), and asks for another name
 * when the seller, the budget or the man says no. */
function autoMarket(D, c) {
  const T = c.tw, mid = T.kind === 'mid', our = xiNow(D, c, c.team), base = clubsAll(D).by.get(c.club)?.xi ?? our, sq = nextSquad(D, c), by = {};
  for (const id of sq) (by[G.classOf(who(D, id))] ??= []).push(levelAt(D, c, id));
  // in January only the places the summer left short: a starter missing, or a place under its thin mark
  const need = mid && sq.length >= 30 ? [] : [...Object.keys(START).filter((k) => (by[k] ?? []).filter((l) => l >= our - 0.03).length < START[k]).map((k) => [k, 'high']),
    ...Object.keys(COVER).filter((k) => sq.length < 28 && (by[k] ?? []).length < (mid ? THIN : COVER)[k]).map((k) => [k, 'medium'])];
  const asked = new Set();
  for (const [cls, pri] of need) {
    if (asked.has(cls) || T.reqs.length >= REQ.most) continue;
    asked.add(cls);
    // cover: a young man first (cover is where clubs bring on youngsters), any age if the director has none
    let r = fileRequest(D, c, { cls, pri, age: pri === 'high' ? 'any' : 'young' });
    if (r && !r.names.length) { cancelRequest(c, T.reqs.indexOf(r)); r = fileRequest(D, c, { cls, pri }); }
    const k = T.reqs.indexOf(r);
    if (!r) break;
    for (let tries = 0; r.done == null && tries < 8; tries++) {
      const aim = base - (pri === 'high' ? 0 : 0.03), ok = r.names.filter((x) => !T.no[x] && (prospect(D, c, x)?.come.P ?? 0) >= 0.5);
      const id = ok.sort((x, y) => Math.abs(levelAt(D, c, x) - aim) - Math.abs(levelAt(D, c, y) - aim))[0];
      if (id != null) { signName(D, c, k, id); continue; }
      const drop = r.names.find((x) => T.no[x]) ?? r.names[0];
      if (drop == null || !anotherName(D, c, k, drop)) break;
    }
  }
}
/** The automatic coach in a January window (the checks and the fast-forward): keeps his key men from the director's
 * sales unless they want the move, then asks for the places the summer left short. Once a window; not mid-match. */
export function autoMid(D, c) {
  const T = c.tw;
  if (!T || T.kind !== 'mid' || T.auto || c.live) return false;
  T.auto = true;
  const R = roles(D, c);
  for (const b of T.bids.filter((x) => !x.done && x.dir === 'sell' && R[x.id] === 'key' && !x.wants)) if (T.keeps < KEEPS) answerBid(D, c, b.id, 'keep');
  autoMarket(D, c);
  return true;
}

// ---------- the other clubs ----------
function othersInit(D, c) {
  c.others = {};
  const ours = new Set([...Object.keys(c.players), ...Object.keys(c.loans ?? {}), ...Object.keys(c.abroad ?? {})].map(Number));
  for (const x of D.clubs) if (x.league === c.league && x.name !== c.club) {
    const men = x.squad.filter((p) => !ours.has(p.id)), sq = men.map((p) => [p.id, r3(p.level)]);
    c.others[x.name] = { sq, z: 0, age: r3(mean(x.squad.map((p) => baseAge(p)))), m0: r4(mean(x.squad.map((p) => p.level))), u: Object.fromEntries(men.map((p) => [p.id, Math.max(0, untilOf(D, c, p.id))])), team: null, lv: r4(xiLevel(D, fromClub(D, x.name))), cash: Math.round(wealthOf(D, x.name) * OTHERS.budget) };
  }
}
const poolBy = (D, league) => cached(D, `pool:${league}`, () => { const by = new Map(); for (const p of D.players) if (p.league !== league && knownAge(p)) { const k = `${G.classOf(p)}:${p.age}`; if (!by.has(k)) by.set(k, []); by.get(k).push(p); } return by; });
/** The other clubs' summer, off screen (OTHERS). Their old retire (P, the dump's exits by age past the 17% of moves,
 * E); men out of contract leave or sign again; some are sold abroad, the eleven's younger men most; one or two boys
 * come up from each academy. Then the clubs, richest first, fill the places of the men who left (always the eleven's,
 * else up to the squad they keep): in their league some of the time (its free agents, or a man another club lets go:
 * one outside its eleven, or any to a richer club, for what the buyer can pay), else abroad: a real man of the kind,
 * of about the level the place had at the start moved by the club's catch-up, drift and a spread, of the age that
 * keeps the squad's mean age; a man the game makes up when no real one is free. Past 30 men a club releases its least
 * good outside the eleven and over 21. Each place keeps its level at the start, so a club holds its strength give or
 * take its drift. */
function othersSummer(D, c) {
  if (!c.others) othersInit(D, c);
  const T = taken(c), pool = poolBy(D, c.league), s = c.idx, used = madeNames(D, c), free = [], C = {}, LV = new Map(), log = MARKET.log ? [] : null;
  const lvOf = (id) => { let v = LV.get(Number(id)); if (v == null) LV.set(Number(id), (v = levelOf(D, c, id))); return v; };
  const away = clubsAll(D).list.filter((x) => x.league !== c.league);
  c.retired ??= [];
  c.abroad ??= {};
  // who goes
  for (const [name, o] of Object.entries(c.others)) {
    o.z = r4(OTHERS.rho * o.z + OTHERS.sd * luck(c, `drift:${name}:${s}`));
    o.cash ??= Math.round(wealthOf(D, name) * OTHERS.budget);
    const was = o.team ?? fromClub(D, name), xi = new Set(xiIds(D, was).map(Number)), stay = [], gone = [...(o.holes ?? [])], out = [];
    o.holes = [];
    for (const [id, slot] of o.sq) {
      const n = Number(id), p = who(D, n), age = baseAge(p) + s - 1, kind = G.classOf(p ?? {}), place = [slot, kind, xi.has(n), n];
      if (!p || dice(c, `oret:${s}:${id}`) < G.retireOtherP(age)) { c.retired.push(n); gone.push(place); out.push(age); delete o.u[id]; continue; }
      if ((o.u[id] ?? 0) <= s - 1) {
        if (dice(c, `oleave:${s}:${id}`) < OTHERS.leave) { free.push({ id: n, kind, age: age + 1, from: name }); gone.push(place); out.push(age); delete o.u[id]; continue; }
        o.u[id] = s - 1 + G.lengthDraw(age + 1, dice(c, `olen:${id}:${s}`));
      }
      if (dice(c, `osell:${s}:${id}`) < OTHERS.sell + (xi.has(n) && age + 1 <= 28 ? OTHERS.sellXi : 0)) {
        const lv = lvOf(n), W = wealthOf(D, name), to = away.filter((x) => Math.abs(x.xi - lv) <= 0.03 && x.W >= W);
        if (to.length) {
          o.cash += Math.round(worthOf(D, c, n, s) * M.leftShare(o.u[id] - s + 1));
          c.abroad[n] = to[Math.floor(dice(c, `osellto:${s}:${id}`) * to.length)].name;
          gone.push(place); out.push(age); delete o.u[id]; continue;
        }
      }
      stay.push([id, slot]);
    }
    // the eleven holds the level the club's money pays for, as the coach's does (E): one fallen more than OTHERS.band
    // under where it began (plus the drift), as its men age, buys a man at that level for its weakest place there and
    // keeps the man he replaces as cover; one risen as far over sells its best man of 28 or under there to a club abroad
    // of his level and replaces him at that level (a club whose usual eleven was not its best by level rose two points in
    // the first summer as men left and better ones took their places; the spread fell a fifth in nine seasons)
    // (the eleven as it will be: the men who stay in it now, and the places that emptied there at their levels)
    const xs = stay.filter(([id]) => xi.has(Number(id))), xg = gone.filter((g) => g[2]), nx = xs.length + xg.length;
    const xl = (xs.reduce((t, [id]) => t + lvOf(id), 0) + xg.reduce((t, g) => t + g[0], 0)) / Math.max(1, nx), aim = (clubsAll(D).by.get(name)?.xi ?? xl) + o.z;
    let drop = null;
    if (xs.length && nx >= 9 && xl < aim - OTHERS.band) { drop = Number(xs.reduce((a, b) => (lvOf(b[0]) < lvOf(a[0]) ? b : a))[0]); gone.push([aim, G.classOf(who(D, drop)), true, drop]); }
    else if (xs.length && nx >= 9 && xl > aim + OTHERS.band) {
      const b = xs.filter(([id]) => baseAge(who(D, id)) + s <= 28).sort((x, y) => lvOf(y[0]) - lvOf(x[0]))[0], n = Number(b?.[0]);
      const to = b ? away.filter((x) => Math.abs(x.xi - lvOf(n)) <= 0.03 && x.W >= wealthOf(D, name)) : [];
      if (to.length) {
        o.cash += Math.round(worthOf(D, c, n, s) * M.leftShare((o.u[n] ?? s) - s + 1));
        c.abroad[n] = to[Math.floor(dice(c, `osellup:${s}:${n}`) * to.length)].name;
        stay.splice(stay.indexOf(b), 1); gone.push([aim, G.classOf(who(D, n)), true, n]); out.push(baseAge(who(D, n)) + s - 1); delete o.u[n];
      }
    }
    C[name] = { o, stay, gone, out, xi, drop, took: new Map(), boys: [], late: [], inn: [], nw: new Set(), done: false };
  }
  // the academies' boys
  for (const [name, X] of Object.entries(C)) {
    const m = mean(X.stay.map(([id]) => lvOf(id))) || X.o.m0, nb = 1 + (dice(c, `oboys:${name}:${s}`) < OTHERS.boys ? 1 : 0);
    for (let k = 0; k < nb; k++) {
      const key = `oboy:${c.seed}:${name}:${s}:${k}`;
      let x = dice(c, `${key}:c`), cls = MIX.at(-1)[0];
      for (const [mm, w] of MIX) { if (x < w) { cls = mm; break; } x -= w; }
      const b = madeMan(D, c, key, { cls, age: 18, j0: s, club: name, level: clip(m + OTHERS.boyLv + 0.02 * luck(c, `${key}:l`), 0.3, 0.9), used });
      (c.made ??= []).push(b);
      D.byId.set(b.id, b);
      T.add(b.id);
      X.boys.push([b.id, b.level]);
      X.o.u[b.id] = s - 1 + G.lengthDraw(18, dice(c, `onew:${b.id}:${s}`));
      X.inn.push(18);
      X.nw.add(b.id);
    }
  }
  // a place in the league: a free agent, or a man another club lets go for what the buyer can pay
  const local = (name, X, kind, age, want) => {
    let best = null, bd = 0.03;
    for (const f of free) if (!f.taken && f.kind === kind && Math.abs(f.age - age) <= 4) { const dl = Math.abs(lvOf(f.id) - want); if (dl <= bd) { bd = dl; best = { id: f.id, f }; } }
    for (const [other, Y] of Object.entries(C)) {
      if (other === name) continue;
      const richer = wealthOf(D, name) > wealthOf(D, other);
      for (const [id] of Y.stay) {
        const n = Number(id), p = who(D, n);
        if (Y.nw.has(n) || G.classOf(p) !== kind || Math.abs(baseAge(p) + s - age) > 4) continue;
        const dl = Math.abs(lvOf(n) - want), inXi = Y.xi.has(n);
        if (dl > bd || (inXi && !richer)) continue;
        const fee = Math.round(worthOf(D, c, n, s) * M.leftShare(Math.max(1, (Y.o.u[n] ?? s) - s + 1)) * (inXi ? M.PREMIUM.key : M.PREMIUM.squad));
        if (fee > X.o.cash) continue;
        bd = dl;
        best = { id: n, from: other, fee, inXi };
      }
    }
    return best;
  };
  // a place filled from abroad: the real man of the kind and age nearest the level asked (ages further out one by one)
  const abroad = (kind, age, want) => {
    let best = null, bd = Infinity;
    for (const w of [0, 1, 2, 3]) {
      for (const a of new Set([age - w, age + w])) for (const p of pool.get(`${kind}:${a - s}`) ?? []) {
        if (T.has(p.id)) continue;
        const dl = Math.abs(lvOf(p.id) - want);
        if (dl < bd) { bd = dl; best = p; }
      }
      if (best && bd <= 0.03) break;
    }
    return best && bd <= 0.03 ? best.id : null;
  };
  const fill = (name, X, places, round) => {
    const o = X.o, have = [...X.stay, ...X.boys], n0 = have.length + places.length;
    // the newcomers bring the squad's mean level to where it started plus the drift, making up for what the men who
    // stay gained or lost over the year and for the boys (E), and its mean age to where it started
    // (the places in the eleven keep their level: making up for the squad's young men growing there took a top club's
    // eleven down five points in nine seasons)
    const nx = places.filter((x) => !x[2]).length, adj = nx ? clip(((o.m0 + o.z) * n0 - have.reduce((t, [id]) => t + lvOf(id), 0) - places.reduce((t, [slot]) => t + slot, 0)) / nx, -OTHERS.adj, OTHERS.adj) : 0;
    const need = o.age * n0 - have.reduce((t, [id]) => t + baseAge(who(D, id)) + s, 0);
    places.forEach(([slot, kind, inXi, was], j) => {
      const k = round ? `l${j}` : j, want = slot + (inXi ? 0 : adj) + OTHERS.pick * luck(c, `olv:${name}:${s}:${k}`);
      const age = Math.max(18, Math.min(33, Math.round(need / places.length + 4 * (dice(c, `oage:${name}:${s}:${k}`) - 0.5))));
      let id = null;
      const L = !round && dice(c, `oloc:${name}:${s}:${k}`) < OTHERS.local ? local(name, X, kind, age, want) : null;
      if (L) {
        id = L.id;
        if (L.f) L.f.taken = true;
        else {
          const Y = C[L.from];
          Y.stay = Y.stay.filter(([x]) => Number(x) !== id);
          (Y.done ? Y.late : Y.gone).push([Y.o.sq.find(([x]) => Number(x) === id)?.[1] ?? lvOf(id), kind, L.inXi, id]);
          Y.out.push(baseAge(who(D, id)) + s - 1);
          delete Y.o.u[id];
          Y.o.cash += L.fee;
          o.cash -= L.fee;
        }
      }
      id ??= abroad(kind, age, want);
      if (id == null) {
        const m = madeMan(D, c, `onew:${c.seed}:${name}:${s}:${k}`, { cls: kind, age, j0: s, club: name, level: Math.max(0.3, Math.min(0.9, want)), used });
        (c.made ??= []).push(m);
        D.byId.set(m.id, m);
        id = m.id;
      }
      T.add(id);
      if (c.abroad[id] != null) delete c.abroad[id];
      if (inXi && was != null) X.took.set(Number(was), Number(id));
      X.stay.push([id, slot]);
      X.nw.add(id);
      X.inn.push(baseAge(who(D, id)) + s);
      o.u[id] = s - 1 + G.lengthDraw(baseAge(who(D, id)) + s, dice(c, `onew:${id}:${s}`));
    });
  };
  // the clubs fill their places, richest first; a club that lost a man to a poorer one after its turn fills that
  // place from abroad after everyone
  const order = Object.keys(C).sort((a, b) => wealthOf(D, b) - wealthOf(D, a));
  for (const name of order) {
    const X = C[name], keep = clip(D.club.get(name)?.squad.length ?? 28, ...OTHERS.size), short = keep - X.stay.length - X.boys.length;
    const places = [...X.gone].sort((a, b) => Number(b[2]) - Number(a[2]) || b[0] - a[0]), nf = Math.max(places.filter((x) => x[2]).length, short);
    // a club short of men past the places that emptied takes on men for the places least covered, at its mean level
    for (let j = places.length; j < nf; j++) {
      const have = {};
      for (const [id] of [...X.stay, ...X.boys]) { const kk = G.classOf(who(D, id)); have[kk] = (have[kk] ?? 0) + 1; }
      for (const [, kk] of places) have[kk] = (have[kk] ?? 0) + 1;
      places.push([X.o.m0, Object.keys(COVER).sort((a, b) => (have[a] ?? 0) - COVER[a] - ((have[b] ?? 0) - COVER[b]))[0], false]);
    }
    fill(name, X, places.slice(0, Math.max(0, nf)), 0);
    X.done = true;
  }
  for (const name of order) if (C[name].late.length) fill(name, C[name], C[name].late, 1);
  // the free agents nobody in the league took leave it
  for (const f of free) if (!f.taken) c.abroad[f.id] = '';
  let moves = 0;
  for (const X of Object.values(C)) {
    const o = X.o;
    let sq = [...X.stay, ...X.boys];
    // past 30 men: the least good outside the eleven, over 21 and not new are released (E)
    if (sq.length > OTHERS.size[1]) {
      const cut = new Set(sq.filter(([id]) => !X.xi.has(Number(id)) && !X.nw.has(Number(id)) && baseAge(who(D, id)) + s > 21).sort((a, b) => lvOf(a[0]) - lvOf(b[0])).slice(0, sq.length - OTHERS.size[1]).map(([id]) => Number(id)));
      for (const id of cut) { c.abroad[id] = ''; delete o.u[id]; X.out.push(baseAge(who(D, id)) + s - 1); }
      sq = sq.filter(([id]) => !cut.has(Number(id)));
    }
    o.sq = sq;
    moves += X.inn.length;
  }
  ROSTER.delete(c.others);
  // each coach keeps his eleven and fills the places of the men who left, best by level now, as the assistant does for
  // the coach's: re-picking the whole eleven by level moved the clubs whose usual eleven is not the best by level in
  // the first summer as if they had done business (Hull City up 4.0 points, Coventry City 3.8; the league 0.9)
  for (const [name, X] of Object.entries(C)) {
    const o = X.o, views = o.sq.map(([id]) => viewOf(D, c, id)).filter(Boolean), t = emptyTeam(name, D.club.get(name).formation);
    const was = o.team ?? fromClub(D, name), here = new Set(o.sq.map(([id]) => Number(id)));
    // a man who left the eleven is replaced there by the man bought for his place (the places keep their levels)
    for (const [l, id] of Object.entries(was.slots)) {
      const n = Number(id), sub = X.took.get(n);
      if (here.has(n) && n !== X.drop) t.slots[l] = id;
      else if (sub != null && here.has(sub)) t.slots[l] = sub;
    }
    fillSlots(D, t, views);
    fillBench(D, t, views);
    const lv = r4(xiNow(D, c, t));
    if (log) log.push({ s, club: name, size: o.sq.length, inn: X.inn, out: X.out, nw: [...X.nw], xi: xiIds(D, t).map(Number), lv0: o.lv, lv, drop: X.drop });
    Object.assign(o, { team: t, dl: o.lv == null ? null : r4(lv - o.lv), lv, n: (o.n ?? 0) + X.inn.length });
  }
  // the made-up men no club holds any more leave the save, as do the records of where they went (a made free agent the
  // coach signed joins after this)
  const held = new Set(Object.values(c.others).flatMap((o) => o.sq.map(([id]) => Number(id))));
  const keep = (id) => held.has(Number(id)) || c.players[id] || c.loans?.[id] || c.end?.signed?.includes(Number(id));
  const dropped = new Set((c.made ?? []).filter((m) => m.club !== c.club && !keep(m.id)).map((m) => m.id));
  c.made = (c.made ?? []).filter((m) => !dropped.has(m.id));
  for (const id of dropped) { delete c.abroad[id]; D.byId.delete(id); }
  c.retired = c.retired.filter((id) => !dropped.has(id));
  if (c.carry) for (const id of Object.keys(c.carry)) if (!held.has(Number(id))) delete c.carry[id];
  ROSTER.delete(c.others);
  if (log) MARKET.log.push(...log);
  return moves;
}
/** Another club's team sheet in this career: after a summer, the eleven its manager picks from the men it holds now. */
export const clubTeam = (D, c, name) => c.others?.[name]?.team ?? fromClub(D, name);
/** Another club's men now (views), or the pack's squad before the first summer. */
export const rosterOf = (D, c, name) => (name === c.club ? squadOf(D, c) : c.others?.[name] ? c.others[name].sq.map(([id]) => viewOf(D, c, id)).filter(Boolean) : (D.club.get(name)?.squad ?? []).map((p) => viewOf(D, c, p.id)));
/** The assistant's eleven and bench from scratch, best by level now (fast-forwards: a coach would re-pick each summer). */
export function repick(D, c) {
  const pool = squadOf(D, c).filter((p) => !c.players[p.id]?.inj);
  c.team.slots = {};
  c.team.bench = [];
  fillSlots(D, c.team, pool);
  fillBench(D, c.team, pool);
}

// ---------- seasons ----------
/** A coach who took over mid-season: his own league record and how many matches he had (every competition), the men's
 *  goals and minutes being only those (joinClub starts them at 0); null when the season was all his. */
export function ownRecord(c) {
  const S = c.season, at = (f) => S.rounds[f.r].day, ours = (f) => f.s && (f.h === c.club || f.a === c.club), lg = (f) => f.tie == null && f.cup == null && !f.eu && !f.cc;
  if (c.inCharge == null || !S.fixtures.some((f) => ours(f) && lg(f) && at(f) < c.inCharge)) return null;
  const mine = S.fixtures.filter((f) => ours(f) && at(f) >= c.inCharge), r = { n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, games: mine.length };
  for (const f of mine.filter(lg)) {
    const [x, y] = f.h === c.club ? f.s : [f.s[1], f.s[0]];
    Object.assign(r, { n: r.n + 1, gf: r.gf + x, ga: r.ga + y, w: r.w + (x > y), d: r.d + (x === y), l: r.l + (x < y) });
  }
  return r;
}
function endSeason(D, c) {
  if (c.tw) closeWindow(D, c);
  const S = c.season;
  SE.settle(S, null, ctxOf(D, c));
  // two tournaments a year (Liga MX, Argentina): the year's table of both ranks the season (E, as their own year table)
  const tb = SE.yearTable(S), pos = tb.findIndex((r) => r.club === c.club) + 1, me = tb[pos - 1], sq = squadOf(D, c), year = S.stages.some((x) => (x.t ?? 0) > 0);
  const top = (key) => sq.map((p) => [p.name, c.players[p.id]?.[key] ?? 0]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const ccn = new Set((S.cc ?? []).map((U) => U.name)), W = SE.winners(S).filter(([n]) => n !== S.cup?.name && n !== S.eu?.name && !ccn.has(n)), champion = W.length ? W.at(-1)[1] : tb[0].club, cw = cupWords(c), ew = euWords(c);
  ccPay(c);
  const ccw = ccMine(c).map((U) => ({ U, w: ccWords(c, U) })).filter((x) => x.w);
  const own = ownRecord(c);
  c.seasons.push({ label: S.label, league: c.league, club: c.club, pos, of: tb.length, p: me.p, w: me.w, d: me.d, l: me.l, gf: me.gf, ga: me.ga, pts: me.pts, champion, titles: W, scorers: top('goals'), minutes: top('min'), settle: c.settle, injuries: c.injuries ?? 0, own,
    board: boardReview(c, pos), aimL: c.board.aim.L, n: tb.length, cup: cw?.run ?? null, cupAim: c.board.cup?.at ?? null, cupName: S.cup?.name ?? null, cupText: cw?.words ?? null, cupWon: Boolean(cw?.won),
    eu: ew ? { name: S.eu.name, at: ew.run.at, rank: ew.run.rank, won: ew.run.at === 5, met: ew.met, text: ew.words } : null,
    cc: ccw.map(({ U, w }) => ({ key: U.key, name: U.name, at: CC.ladderAt(U, w.run), won: w.run.won, met: w.met, text: w.words })) });
  c.phase = 'season-end';
  const champs = W.length ? W.map(([n, w]) => `${n}: ${w === c.club ? 'you won it!' : `${w}.`}`).join(' ') : tb[0].club === c.club ? 'Champions!' : `Champions: ${tb[0].club}.`;
  const rec = (x) => `won ${x.w}, drew ${x.d}, lost ${x.l}, goals ${x.gf}-${x.ga}`;
  event(c, `Season over: ${ordinal(pos)} of ${tb.length}${year ? ' in the year\'s table' : ''} with ${me.pts} points.`, `${champs} ${own ? `Your ${plural(own.n, 'league match', 'league matches')}: ${rec(own)}. The club's season: ${rec(me)}.` : `Your record: ${rec(me)}.`}`);
  const rv = c.seasons.at(-1).board;
  event(c, `The board's review: aim ${rv.met ? 'met' : 'missed'}.`, rv.words);
  if (cw) event(c, `${S.cup.name}: ${cw.won ? 'you won it!' : 'your run is over.'}`, cw.words);
  if (ew) event(c, `${S.eu.name}: ${ew.run.at === 5 ? 'you won it!' : 'your run is over.'}`, ew.words);
  for (const { U, w } of ccw) event(c, `${U.name}: ${w.run.won ? 'you won it!' : 'your run is over.'}`, cap(w.words.slice(U.name.length + 2)));
  // who goes up and down, in every country (v1.1 row 9); the coach's club's next division and his board's word
  const was = c.inbox[0], fire = moveEnd(D, c, tb, pos, me), mvNews = c.inbox.slice(0, was ? Math.max(0, c.inbox.indexOf(was)) : c.inbox.length);
  // next season's European places from this table (euFor reads it); a European title brings its own place. A second
  // tier coach's from the top flight's season as played from strength (S.up.top)
  const assoc = D.europe?.assoc?.[c.league];
  if (assoc && augMay(c.league)) { const holder = S.eu?.winner === c.club ? { comp: S.eu.key === 'uecl' ? 'uel' : 'ucl', club: c.club } : null; c.euNext = { yi: S.yi + 1, league: c.league, holder: holder?.club ?? null, ...entrantsOf(D, assoc, S.div === 2 ? S.up?.top ?? [] : tb.map((r) => r.club), S.cup?.winner ?? null, holder) };
    // the season's end says next season's places (v1.1 QA sweep 2: only his own, and only on next season's first day)
    const N = c.euNext, mine = EU_KEYS.find((k) => N[k].includes(c.club)), lines = EU_KEYS.filter((k) => N[k].length).map((k) => `${D.europe.comps[k].name}: ${andList(N[k])}`);
    if (lines.length) { event(c, `Europe next season: ${mine ? `${c.club} play in the ${D.europe.comps[mine].name}` : `no place for ${c.club}`}.`, `From the ${lgShortOf(D, c.league)}: ${lines.join('; ')}.`); mvNews.push(c.inbox[0]); }
  }
  // next season's continental places from this table (ccFor reads it), the cups' winners from his league first
  if (CC_CONF[c.league] && S.cc) c.ccNext = { yi: S.yi + 1, league: c.league, order: (S.div === 2 ? S.up?.top ?? [] : tb.map((r) => r.club)), won: S.cc.filter((U) => U.winner && D.club.get(U.winner)?.league === c.league).map((U) => [U.key, U.winner]) };
  else if (CC_CONF[c.league]) c.ccNext = { yi: S.yi + 1, league: c.league, order: S.div === 2 ? S.up?.top ?? [] : tb.map((r) => r.club), won: [] };
  // the tournaments between the seasons his men are expected at, with the season end's news (v1.1 QA sweep 2)
  const ahead = !fire && summerAhead(D, c);
  if (ahead) mvNews.push(ahead);
  c.offers = offersAtEnd(D, c);
  if (c.offers.length) event(c, `${c.offers.length === 1 ? `${c.offers[0].club} want` : `${plural(c.offers.length, 'club')} want`} you as their coach.`, `${c.offers.map((o) => `${o.club} (${D.lgname(o.league).replace(/ \(.*\)$/, '')})`).join(', ')}. Answer on the season's page: take one and you move there for next season; turn them down and you stay.`);
  for (const pr of c.promises) event(c, `Your promise to ${surname(who(D, pr.id).name)} lapses.`, 'The season ended before it fell due, so nobody holds it against him or you.');
  c.promises = [];
  // the news so far: a coach let go below keeps it and loses the summer's business news, which is the club's now
  const sofar = new Set(c.inbox);
  const E = seasonEnd(D, c), deb = (c.debuts ?? []).map((id) => who(D, id)?.name).filter(Boolean);
  c.seasons.at(-1).debuts = deb;
  if (E.ret.length) event(c, `${plural(E.ret.length, 'man', 'men')} of yours ${E.ret.length === 1 ? 'retires' : 'retire'}: ${E.ret.map((r) => surname(who(D, r.id).name)).join(', ')}.`, E.ret.map((r) => `${who(D, r.id).name} retires${r.why ? ` ${r.why}` : ''}.`).join(' '));
  if (E.deals.length) event(c, `${plural(E.deals.length, 'contract')} ${E.deals.length === 1 ? 'runs out: offer him a new one or let him go' : 'run out: offer new ones or let them go'}, on the season's page.`, E.deals.map((d) => surname(who(D, d.id).name)).join(', ') + '.');
  event(c, `The academy puts forward ${plural(E.youth.length, 'youngster')} for a first contract.`, `${E.youth.map((y) => { const m = who(D, y.id), b = ceilingOf(D, c, y.id); return `${m.name} (${posName(m)}${b ? `, the scouts see him reaching ${b[0]} to ${b[1]}` : ''})`; }).join('; ')}. Sign the ones you want on the season's page; the others go home.`);
  for (const id of E.back ?? []) { const ps = c.players[id]; if (ps?.loan) event(c, `${who(D, id).name} is back from his loan at ${ps.loan.club}.`, `${ps.loan.min ? `${num(ps.loan.min)} league minutes there` : 'He did not play there'}. Open his card to see how he changed.`); }
  openWindow(D, c, 'summer');
  // who went up and down is the season end's news: on top of the summer's items (v1.1 row 9 QA: eight window items hid it)
  if (mvNews.length) c.inbox = [...mvNews, ...c.inbox.filter((e) => !mvNews.includes(e))];
  if (fire) {
    // the board let him go with the club's fall: the summer's business is the club's now (as a sacking in the season)
    c.sacked = { day: c.day, label: S.label, pos, of: tb.length, p: me.p, w: me.w, d: me.d, l: me.l, gf: me.gf, ga: me.ga, pts: me.pts, why: fire, club: c.club, league: c.league, weeks: 0, games: c.board.pts.length, end: true };
    Object.assign(c, { phase: 'sacked', tw: null, move: null });
    c.seasons.at(-1).sacked = true;
    // the contracts, the academy's boys, the window, its bids and asks are the club's to settle (v1.1 QA: "6 contracts
    // run out: offer new ones" under "The board of Hull City have sacked you")
    c.inbox = c.inbox.filter((e) => sofar.has(e) || mvNews.includes(e));
    event(c, `The board of ${c.club} have sacked you.`, fire);
  }
}
/** The season's moves (worldEnd) for the coach: his club up, down, or staying; a relegated coach's board keeps him or
 * lets him go (keepChance, E), a coach whose club falls out of the second tier goes. Returns the sacking's words, or
 * null. */
function moveEnd(D, c, tb, pos, me) {
  const S = c.season, mv = worldEnd(D, c, tb), T = T2.TIERS[c.league];
  c.seasons.at(-1).div = S.div ?? 1;
  if (!mv) return null;
  const top = lgShortOf(D, c.league), say = T2.moveWords(T, mv, top);
  if (say) event(c, S.div === 2 ? `The ${T.name}'s season is over: who goes up.` : `The ${top}'s season is over: who goes down.`, say);
  const rec = c.seasons.at(-1);
  if (S.div === 2 && mv.up.includes(c.club)) {
    rec.move = 'up';
    Object.assign(c, { div: 1, downAt: null });
    event(c, `Promoted: ${c.club} go up to the ${top}!`, `The board are delighted. Next season ${c.club} play in the ${top}.`);
    return null;
  }
  if (S.div === 2 && mv.gone.includes(c.club)) {
    rec.move = 'out';
    return `${c.club} go down to the third tier, ${ordinal(pos)} of ${tb.length} in the ${T.name}. The board want a new coach for the climb back.`;
  }
  if (S.div !== 2 && mv.down.includes(c.club)) {
    rec.move = 'down';
    const p = keepChance(c.board.aim), keep = c.board.safe || dice(c, `keep:${c.idx}:${c.club}`) < p;
    if (!keep) return `${c.club} go down to the ${T.name} after finishing ${ordinal(pos)} of ${tb.length}, where the aim was ${c.board.aim.short}. The board want a new coach for the second tier.`;
    Object.assign(c, { div: 2, downAt: c.idx + 1 });
    event(c, `Relegated: ${c.club} go down to the ${T.name}.`, `The board keep you for the climb back: next season ${c.club} play in the ${T.name}, with ${Math.round(100 * tierMoney(c, c.idx + 1))}% of this season's money${PARACHUTE[c.league] ? ' (parachute payments included)' : ''}.`);
    return null;
  }
  return null;
}
/** Next season: the same league, a new calendar a year on, every man a year older and changed by it (development and
 * ageing at the season's end). Who retired or left goes; the academy's youngsters and any free agents come; the other
 * clubs do their business. Six weeks off cost what was learned (two weeks of grace, then the monthly fade);
 * pre-season brings fitness back and sharpness to .8. */
export function nextSeason(D, c) {
  if (c.phase !== 'season-end') return false;
  if (c.move) {
    const o = c.move;
    c.idx++;
    joinClub(D, c, o, c.season.yi + 1);
    return true;
  }
  const E = c.end ?? seasonEnd(D, c), was = c.idx, yi = c.season.yi;
  // what the coach left open his assistant decides now; the squad news says which were his
  const auto = new Set(autoEnd(D, c).map((x) => x.id));
  // the window closes: the bids nobody answered go the director's way, the loans go
  const T = closeWindow(D, c) ?? { sold: [], signed: [], loans: [] }, lent = T.loans.filter((L) => c.loans?.[L.id]?.s === was + 1);
  const leave = [...E.ret.map((r) => ({ id: r.id, why: 'retired' })), ...E.deals.filter((d) => d.pick === 'go' || d.ok === false).map((d) => ({ id: d.id, why: d.pick === 'go' ? (auto.has(d.id) ? 'let go by your assistant' : 'let go') : 'turned down a new contract' }))].filter((x) => c.players[x.id]);
  for (const d of E.deals) if (d.ok && c.players[d.id]) { c.players[d.id].until = was + d.len; c.players[d.id].ue = false; }
  c.abroad ??= {};
  c.retired ??= [];
  for (const x of leave) { dropOurs(c, x.id); if (x.why === 'retired') c.retired.push(x.id); else c.abroad[x.id] = ''; }
  c.gone = [...(c.gone ?? []), ...leave.map((x) => ({ ...x, name: who(D, x.id)?.name ?? '', s: was }))].slice(-80);
  // the academy's youngsters not signed go home: the save forgets them
  const kept = E.youth.filter((y) => y.pick === 'sign').map((y) => y.id), home = new Set(E.youth.filter((y) => y.pick !== 'sign').map((y) => y.id));
  const nm = (id) => who(D, id)?.name, sur = (id) => surname(nm(id) ?? '');
  Object.assign(c.seasons.at(-1) ?? {}, { left: leave.map((x) => nm(x.id)).filter(Boolean), youth: kept.map(nm), signed: [...E.signed.map(nm), ...T.signed.map((x) => nm(x.id))], sold: T.sold.map((x) => nm(x.id)), loaned: lent.map((L) => nm(L.id)) });
  c.made = (c.made ?? []).filter((m) => !home.has(m.id));
  for (const id of home) D.byId.delete(id);
  c.idx++;
  const moved = othersSummer(D, c);
  for (const id of kept) c.players[id] = newPlayer(D, id, c.day, c, { j: c.idx, until: was + G.lengthDraw(17, dice(c, `ylen:${id}`)), pm: 0 });
  for (const f of E.fa) if (E.signed.includes(f.id) && !c.players[f.id]) c.players[f.id] = newPlayer(D, f.id, c.day, c, { j: c.idx, until: was + f.len, dv: dvOf(D, c, f.id), pm: null });
  // past 30 men the director releases the least valuable men over 21 who were here last season
  const cut = releaseOver30(D, c, Object.keys(c.players).map(Number).filter((id) => c.players[id].j < c.idx), was);
  // the assistant fills the places of the men who left, from the fit men, best by level now
  const before = JSON.stringify(c.team.slots), pool = squadOf(D, c).filter((p) => !c.players[p.id].inj);
  fillSlots(D, c.team, pool);
  fillBench(D, c.team, pool);
  const filled = before !== JSON.stringify(c.team.slots), ended = c.day, began = c.season.rounds[0]?.day ?? ended;
  c.season = buildSeason(D, c, c.idx, yi + 1);
  c.day = c.season.rounds[0].day - 7;
  c.now = c.day * 24 + 10;
  c.injuries = 0;
  c.debuts = [];
  c.end = null;
  c.offers = [];
  c.board.aim = aimOf(D, c);
  c.board.cup = cupAimOf(D, c);
  c.board.eu = euAimOf(D, c);
  c.board.cc = ccAimsOf(D, c);
  // the men who left take their minutes together with them
  for (const k of Object.keys(c.chem ?? {})) if (!k.split('|').every((id) => c.players[id])) delete c.chem[k];
  // the summer is not judged: the board's clock starts again at the first match (it read the break as three months
  // of results, so one defeat in the opener could get a coach sacked)
  c.board.last = null;
  for (const [id, ps] of Object.entries(c.players)) {
    if (ps.j < c.idx) ps.pm = ps.min;
    for (let k = 0; k < 6; k++) if (ps.fam[k] > ps.m0[k]) ps.fam[k] = ps.m0[k] + (ps.fam[k] - ps.m0[k]) * 0.93 ** (28 / 30);
    // over the summer the injured heal or stay out; an ACL's young-man slowness ends after two seasons. One still out
    // gets the doctor's word from pre-season: the word from the day he was hurt read "back in 9-10 months" in August
    // for an ACL from May
    if (ps.inj && ps.inj.until <= c.day) heal(D, c, id, ps, c.day, true);
    else if (ps.inj) ps.inj.back = backIn(ps.inj.until - c.day);
    ps.slow = ps.slow.filter((s) => s.s == null || s.s > c.idx);
    const L0 = ps.inj ? 0.05 : CHRONIC0 * (ps.gk ? GK_LOAD : 1);
    Object.assign(ps, { d: 0, at: c.day * 24, sharp: ps.inj ? ps.sharp : 0.8, fit: Math.min(1, ps.fit - 0.045 + 0.1), used: ps.used.map(() => c.day), last: c.day, idle: 0, lm: 0, min: 0, apps: 0, goals: 0, sw: 0, a: L0, ch: L0, pend: 0, ew: c.day, hd: [] });
    // a summer off: confidence halfway back to normal, minutes counted afresh; trust stays (E)
    Object.assign(ps, { conf: r3(ps.conf / 2), mh: [], drop: null });
    if (ps.duty && ps.duty.back <= c.day) delete ps.duty; // back over the summer
    delete ps.lag;
    // the yellows go at the season's end; the bans still to serve carry, but a cup's for yellows (England's repealed, E elsewhere)
    ps.bk = {};
    if (ps.ban) ps.ban = ps.ban.filter((b) => !(b.scope === 'cup' && b.why === 'y'));
  }
  summerIntl(D, c, ended, began);
  Object.assign(c, { phase: 'plan', live: null, rest: [] });
  advance(D, c);
  event(c, `Season ${c.season.label} starts.`, `First match ${dateText(nextFixture(c)?.day ?? c.season.rounds[0].day)}. Your players are a year older and changed over the summer: open a man's card to see how. Six weeks off cost a little of what they knew of your game.${c.season.note ? ` ${c.season.note}` : ''}`);
  const bits = [
    leave.length && `${plural(leave.length, 'man', 'men')} left (${leave.map((x) => `${sur(x.id)}, ${x.why}`).join('; ')})`,
    T.sold.length && `${plural(T.sold.length, 'man', 'men')} sold (${T.sold.map((x) => `${sur(x.id)} to ${x.club}, ${M.euros(x.fee)}`).join('; ')})`,
    T.signed.length && `${plural(T.signed.length, 'signing')} (${T.signed.map((x) => `${sur(x.id)} from ${x.club}, ${x.free ? 'free' : M.euros(x.fee)}`).join('; ')})`,
    lent.length && `${plural(lent.length, 'youngster')} out on loan (${lent.map((L) => `${sur(L.id)} at ${L.club}`).join('; ')})`,
    kept.length && `${plural(kept.length, 'youngster')} came up from the academy (${kept.map(sur).join(', ')})`,
    E.signed.length && `${plural(E.signed.length, 'free agent')} signed (${E.signed.map(sur).join(', ')})`,
    cut.length && `${plural(cut.length, 'man', 'men')} released to keep the squad at 30 (${cut.map(sur).join(', ')})`,
  ].filter(Boolean);
  if (bits.length) event(c, `Your squad for ${c.season.label}: ${Object.keys(c.players).length} men.`, `${cap(bits.join(', '))}.${filled ? ' Your assistant filled the empty places on your team sheet: check it before the first match.' : ''}`);
  if (moved) {
    const ch = Object.entries(c.others).filter(([, o]) => o.dl != null).sort((a, b) => b[1].dl - a[1].dl);
    // a change that rounds to nothing is not news: name only the clubs up or down by 0.1 or more
    const sg = (x) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}`, up = ch.filter(([, o]) => o.dl >= 0.0005).slice(0, 2), down = ch.filter(([, o]) => o.dl <= -0.0005).slice(-2).reverse();
    const say = (xs) => xs.map(([n, o]) => `${n} ${sg(o.dl)}`).join(', ');
    event(c, `The other clubs did their business: ${plural(moved, 'new man', 'new men')} across the ${c.div === 2 ? lgShortOf(D, c.league) : 'league'}.`, `${up.length || down.length ? `Their elevens' level since last season, ${[up.length && `most up: ${say(up)}`, down.length && `most down: ${say(down)}`].filter(Boolean).join('; ')}.` : 'Their elevens are much as they were.'}`);
  }
  event(c, `The board's aim for the season: ${c.board.aim.say}`, `They meet you after the 6th and the 12th match.${c.board.pat > 1 ? ' After last season they will be quicker to act.' : ''}`);
  if (c.board.cup) event(c, `In the ${c.season.cup.name} they want you to ${c.board.cup.say.charAt(0).toLowerCase()}${c.board.cup.say.slice(1)}`, c.board.cup.why);
  euStart(c);
  ccStart(c);
  return true;
}

// ---------- job offers and moving clubs (stage 3c, jobs.js) ----------
/** Every club of the 26 leagues with its usual eleven's level (the pack's, E: a club's level now is only followed in
 * the coach's own league) and its strength rank in its league. */
const clubLevels = (D) => cached(D, 'levels', () => {
  const by = {};
  for (const x of D.clubs) (by[x.league] ??= []).push({ name: x.name, league: x.league, level: mean(x.xi.map((i) => who(D, i)?.level ?? 0)) });
  return Object.values(by).flatMap((xs) => xs.sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)).map((x, i) => ({ ...x, rank: i + 1, n: xs.length })));
});
/** An offer as the page shows it: the club, its league, what its board would want, its budget in words. */
function offerOf(x, day) {
  const a = aimFor(x.league, x.rank, x.n);
  return { club: x.name, league: x.league, level: x.level, rank: x.rank, n: x.n, aim: a.say, short: a.short, budget: J.budgetWords(x.rank, x.n), day };
}
const keyed = (c, key) => mulberry((c.seed ^ Math.floor(hash(key) * 4294967296)) >>> 0);
/** The clubs that call: their own coach gone (E: at a season's end 28% of clubs change coach, P, the local dump; in a
 * season, about one in eleven has changed in the last two months, from 44% leaving mid-season, P), not his own club
 * and not one he left in his last three jobs. */
function market(D, c, key, share) {
  const skip = new Set([c.club, ...(c.jobs ?? []).slice(-3).map((j) => j.club)]);
  // the top flights as they stand (v1.1 row 9: a club gone down does not call; second-tier clubs calling is step 2)
  const top = (x) => !c.divs?.[x.league] || c.divs[x.league].t1.includes(x.name);
  return { clubs: clubLevels(D).filter((x) => !skip.has(x.name) && top(x) && dice(c, `open:${key}:${x.name}`) < share), skip: [...skip] };
}
const lastLevel = (D, c) => clubLevels(D).find((x) => x.name === (c.sacked?.club ?? c.club))?.level ?? 0.5;
function offersAtEnd(D, c) {
  const m = market(D, c, `end:${c.idx}:${c.jobs?.length ?? 1}`, 0.283);
  return J.endOffers(keyed(c, `offers:${c.idx}:${c.jobs?.length ?? 1}`), { clubs: m.clubs, lastLevel: lastLevel(D, c), rec: J.record(c.seasons), skip: m.skip }).map((x) => offerOf(x, c.day));
}
/** His own chance of a call within a year at the record he has now (jobs.js weekOffer's weekly chance over 52 weeks):
 *  the page's "four in ten within a year" is everyone's, and a first season sacked low down waits two years at the
 *  median (v1.1 QA: 121-123 weeks; ~/coach-sim-work/v11fix/qa/jobsmeasure.mjs). */
export const callOdds = (c) => 1 - (1 - Math.min(0.5, J.WEEK * Math.exp(J.REC * J.record(c.seasons)))) ** 52;
/** An offering club against the one he left, by the eleven's level across leagues (the rank in its own league can read
 *  big: the strongest Russian side is weaker than a Premier League one, v1.1 QA). */
export function levelWords(D, c, o) {
  const from = c.sacked?.club ?? c.club, d = o.level - lastLevel(D, c);
  return d > 0.005 ? `a stronger side than ${from}` : d < -0.005 ? `a weaker side than ${from}` : `about as strong as ${from}`;
}
/** A sacked coach waits: each week the old league plays on, and a club may call (jobs.js weekOffer). Stops at the first
 * offer, on the day of that week the club calls. Returns the weeks waited. */
export function waitWeeks(D, c, n = 1) {
  if (c.phase !== 'sacked') return 0;
  let k = 0;
  while (k < n) {
    k++;
    c.sacked.weeks = (c.sacked.weeks ?? 0) + 1;
    const w = c.sacked.weeks, m = market(D, c, `wk:${Math.floor(w / 8)}`, 0.09);
    const o = J.weekOffer(keyed(c, `wk:${w}:${c.jobs?.length ?? 1}`), { clubs: m.clubs, lastLevel: lastLevel(D, c), rec: J.record(c.seasons), skip: m.skip });
    // a club calls on any day of the week (E), not on the weekday of his sacking: the weeks counted from a Saturday
    // sacking had 7 of 9 new jobs start on a match day, the caretaker's (v1.1 careercheck)
    c.day += o ? 1 + Math.floor(keyed(c, `wkday:${w}:${c.jobs?.length ?? 1}`)() * 7) : 7;
    c.now = c.day * 24 + 10;
    SE.settle(c.season, null, ctxOf(D, c), c.now);
    if (o) {
      const x = offerOf(o, c.day);
      c.offers = [...(c.offers ?? []).filter((y) => y.club !== x.club), x].slice(-3);
      event(c, `${x.club} call: they offer you the job.`, `${D.lgname(x.league).replace(/ \(.*\)$/, '')}; their board would want you to ${x.aim.charAt(0).toLowerCase()}${x.aim.slice(1)} ${cap(x.budget)}. ${plural(w, 'week')} since the sacking.`);
      break;
    }
  }
  return k;
}
/** Past 30 men the director releases the least valuable of the men given who are over 21 (E: the real clubs' used
 * squads run 24 to 33, P): at each season's start of the men who were here last season, and of a club's men when the
 * coach takes it over for a season's start. Returns the men released. */
function releaseOver30(D, c, ids, s) {
  const cut = ids.filter((id) => devAge(c, who(D, id)) > 21).sort((a, b) => worthOf(D, c, a, c.idx) - worthOf(D, c, b, c.idx)).slice(0, Math.max(0, Object.keys(c.players).length - 30));
  c.abroad ??= {};
  for (const id of cut) { dropOurs(c, id); c.abroad[id] = ''; }
  c.gone = [...(c.gone ?? []), ...cut.map((id) => ({ id, why: 'released: the squad was over 30', name: who(D, id)?.name ?? '', s }))].slice(-80);
  return cut;
}
/** Take an offer: at a season's end the move happens when the next season starts; out of work, straight away. */
export function takeOffer(D, c, i) {
  const o = c.offers?.[i];
  if (!o) return false;
  if (c.phase === 'season-end') {
    c.move = o;
    c.offers = [];
    // the old club's summer window is no longer his: what he asked for there stays with them, nothing is owed
    c.tw = null;
    event(c, `You agree to take over ${o.club} next season.`, `You leave ${c.club} when this season's business is done; its summer transfers are its director's now. Your record goes with you.`);
    return true;
  }
  if (c.phase !== 'sacked') return false;
  joinClub(D, c, o);
  return true;
}
export function declineOffer(D, c, i) {
  const o = c.offers?.[i];
  if (!o) return false;
  c.offers.splice(i, 1);
  event(c, `You turn down ${o.club}.`, c.phase === 'sacked' ? 'You wait for another call.' : `You stay at ${c.club}.`);
  return true;
}
/** The coach moves: the new club's men (as they are now: development since the pack), its usual shape and eleven, a new
 * board; his seasons go with him. The league's season that is on (or the next to start): he takes over mid-season,
 * the table as it stands, or waits for the first match. The other clubs of the old league go back to the pack's
 * squads (E: the summer business is only followed in the coach's league). */
function joinClub(D, c, o, yi0 = null) {
  const from = c.club, mid = c.phase === 'sacked';
  // stage 3b's business stays with the old club: its men out on loan, any window, the January window already used
  Object.assign(c, { club: o.club, league: o.league, div: 1, downAt: null, others: null, made: [], players: {}, chem: {}, promises: [], rest: [], focus: null, debuts: [], end: null, injuries: 0, offers: [], sacked: null, live: null, move: null, gone: [], loans: {}, tw: null, twDone: null });
  c.jobs = [...(c.jobs ?? []), { club: o.club, league: o.league, label: null, from }];
  let S = null;
  // a season he still has a match in: the league's last round can be a play-off or a final his club is not in, and
  // landing there left him in a finished season with no match to play (v1 QA: Leeds after its 38 of 38; the club page
  // threw in planWeek, on reload too). A league stage is drawn only when it starts, and holds every club: its rounds count
  const late = (r) => S.rounds[r].day >= c.day + 7;
  const left = () => S.fixtures.some((f) => (f.h === o.club || f.a === o.club) && late(f.r)) || S.stages.some((st) => !st.made && TABLE_KINDS.has(st.kind) && st.slots.some(late));
  for (let yi = yi0 ?? Math.max(0, c.idx - 1); yi < c.idx + 60; yi++) { S = buildSeason(D, c, c.idx, yi); if (S.rounds.at(-1).day >= c.day + 7 && left()) break; }
  c.season = S;
  c.jobs.at(-1).label = S.label;
  if (S.rounds[0].day - 7 >= c.day) c.day = S.rounds[0].day - 7;
  c.now = c.day * 24 + 10;
  for (const p of D.club.get(o.club)?.squad ?? []) c.players[p.id] = newPlayer(D, p.id, c.day, c, { dv: dvOf(D, c, p.id), j: c.idx });
  c.team = fromClub(D, o.club);
  c.board = newBoard(D, c);
  c.settle = planFam(D, c);
  c.phase = 'plan';
  // the matches before he arrived were played under the old coach
  SE.settle(S, null, ctxOf(D, c), c.now);
  // a match within two days of his arrival is the caretaker's: he starts the day after it (v1 QA: 13 of 28 mid-season
  // takeovers had their first match the same day, a training week of 0 days; a new coach gets a day or two, E)
  const nx0 = SE.nextOf(S, o.club), d0 = nx0 && S.rounds[nx0.f.r].day, care = nx0 && d0 - c.day < 2 ? { f: nx0.f, gap: d0 - c.day } : null;
  if (care) { c.day = d0 + 1; c.now = c.day * 24 + 10; SE.settle(S, null, ctxOf(D, c), c.now); }
  // his first day in charge: the season's end tells his own matches from the club's season (v1.1 QA)
  c.inCharge = c.day;
  advance(D, c);
  const going = SE.over(S) ? 0 : S.fixtures.some((f) => f.s && (f.h === o.club || f.a === o.club));
  // taking over for a season's start, his squad is kept to 30 as it is at each season's start (v1 QA: a summer move to
  // Atalanta brought the pack's 35); mid-season that waits for the summer
  const cut = going ? [] : releaseOver30(D, c, Object.keys(c.players).map(Number), c.idx);
  if (cut.length) refill(D, c);
  startWords(D, c, `You take charge of ${o.club}${going ? ' mid-season' : ''}.`);
  // the caretaker's match, so the result already on the page is explained (v1.1)
  if (care?.f.s) {
    const f = care.f, home = f.h === o.club, [x, y] = home ? f.s : [f.s[1], f.s[0]];
    event(c, `The caretaker took ${weekday(d0)}'s match: ${x > y ? 'won' : x === y ? 'drew' : 'lost'} ${x}-${y} ${home ? 'at home to' : 'away at'} ${home ? f.a : f.h}.`,
      `${SE.whatOf(S, f)}. You arrived ${care.gap ? 'the day before it' : 'on the day of it'}, too late to prepare the side; your first day in charge is ${weekday(c.day)}.`);
  }
  if (cut.length) event(c, `The director releases ${plural(cut.length, 'man', 'men')} to keep your squad at 30.`, `The least valuable men over 21: ${names(D, cut)}.`);
  // arriving while the new league's mid-season window is open (or opens before his first match): it opens now
  const nx = nextFixture(c);
  if (nx) windowTick(D, c, c.day, nx);
  return true;
}
/** What the assistant does with offers (fast-forward, the checks): takes the best that is a step up, or any job when
 * out of work. */
export function autoOffers(D, c) {
  const now = c.phase === 'sacked' ? null : clubLevels(D).find((x) => x.name === c.club)?.level ?? null;
  const best = (c.offers ?? []).map((o, i) => [o, i]).sort((a, b) => b[0].level - a[0].level)[0];
  if (best && J.wouldTake(best[0].level, now)) return takeOffer(D, c, best[1]), best[0];
  return null;
}

/** Fast-forward n of the coach's matches from club strength (the page's debug hook: window.game.career.sim). */
export function simWeeks(D, c, n = 1) {
  let k = 0;
  while (k < n && c.phase !== 'season-end' && simMatch(D, c)) k++;
  return k;
}
/** A Liga Profesional season saved before 6 Dec 2026 (v1.1 row 8): Argentina's 2027 league became one table of 30 cut in
 * two (formats.js), and the old two zones' stages can no longer be drawn. Each table stage not yet made becomes the next
 * rounds of one round robin, as many as its dates (so the calendar stands), and its play-offs the table's top 16; a
 * stage already made plays on as it was. */
function argOld(S) {
  if (S?.league !== 'Liga Profesional' || !S.stages?.some((st) => !st.made && st.zones === 'arg')) return;
  const done = new Set();
  let at = 0;
  for (const st of S.stages) {
    if (!TABLE_KINDS.has(st.kind)) continue;
    const n = st.slots.length;
    if (!st.made && st.zones === 'arg') {
      Object.assign(st, { kind: 'rr', part: [at, at + n] });
      for (const k of ['zones', 'inter', 'flip']) delete st[k];
      done.add(st.t);
    }
    at += n;
  }
  for (const st of S.stages) if (st.kind === 'ko' && !st.made && st.per === 'group' && done.has(st.t)) { st.top = 16; delete st.per; }
  const OLD = 'Apertura and Clausura: two zones of 15, your zone once and two matches across the zones; the top eight of each zone go into a knockout.';
  if (S.note) S.note = S.note.replace(OLD, done.has(0) ? 'One table of 30, everyone once, split in two: after the first half the top 16 play a knockout for the Apertura, after the second for the Clausura.'
    : 'The Apertura in two zones of 15, the top eight of each into a knockout; the Clausura one table of all 30, the top 16 into a knockout.');
}
/** Saves this version can open: its own, and versions 1 (stage 0), 2 (stage 1), 3 (stage 2), 4 (stage 3a), 5
 * (stage 3b), 6 (stage 3c), 7 (v1.1 row 9) and 8 (v1.1 row 13), which it brings up to date. */
export const canLoad = (raw) => Boolean(raw && [1, 2, 3, 4, 5, 6, 7, 8, SCHEMA].includes(raw.v) && raw.season);
/** A saved career, checked: an unknown schema or a club the pack no longer has opens nothing. A version 1 save gets
 * the stage 1 fields: no injuries, no history, the loads of a man in his usual week. A version 2 save gets stage 2:
 * normal confidence, trust .5, no promises, and a board whose aim is set now, with its form from this season's results
 * and the honeymoon what is left of the first eight matches. A version 4 save gets stage 3b: nobody on loan, the men
 * who left its squad at no club, no window open (the summer's opens on the season's end page, January's after the
 * next match in its dates). */
export function load(D, raw) {
  if (!canLoad(raw) || !D.club.has(raw.club)) return null;
  guessAges(D);
  if (raw.v === 1) {
    for (const [id, ps] of Object.entries(raw.players)) Object.assign(ps, bodyOf(D, id, raw.day));
    Object.assign(raw, { v: 2, injuries: 0 });
    if (raw.live) raw.live.inj = [];
  }
  if (raw.v === 2) {
    for (const ps of Object.values(raw.players)) Object.assign(ps, mindOf());
    const pts = raw.season.fixtures.filter((f) => f.s && (f.h === raw.club || f.a === raw.club)).map((f) => { const [x, y] = f.h === raw.club ? f.s : [f.s[1], f.s[0]]; return x > y ? 3 : x === y ? 1 : 0; });
    const hm = Math.max(0, HONEYMOON - raw.seasons.reduce((s, x) => s + x.p, 0) - pts.length);
    Object.assign(raw, { v: 3, promises: [], board: { ...newBoard(D, raw), pts: pts.slice(-20), hm, last: hm ? null : raw.day } });
  }
  if (raw.v === 3) {
    // stage 3a: the squad was the pack's; development starts from this season (dev0), contracts from the pack or drawn
    for (const p of D.club.get(raw.club)?.squad ?? []) raw.players[p.id] ??= newPlayer(D, p.id, raw.day);
    Object.assign(raw, { v: 4, made: [], end: null, others: null, gone: [], retired: [], debuts: [], dev0: raw.idx });
    for (const [id, ps] of Object.entries(raw.players)) if (!ps.dv) Object.assign(ps, growthOf(D, raw, id, { j: raw.idx }));
    if (raw.phase === 'season-end') raw.seasons.at(-1).debuts ??= [];
  }
  if (raw.v === 4) {
    const gone = raw.gone ?? [];
    Object.assign(raw, { v: 5, loans: {}, tw: null, abroad: Object.fromEntries(gone.filter((g) => g.why !== 'retired').map((g) => [g.id, ''])), retired: [...(raw.retired ?? []), ...gone.filter((g) => g.why === 'retired').map((g) => g.id)] });
  }
  if (raw.v === 5) {
    // stage 3c: the season in play becomes one table stage of the season engine; its real format and the cup start
    // with the next season. No chemistry from before (career minutes together start now). Stage 3b's loans, window
    // and money stay as they are: its windows run on the season's dates, which the season engine keeps.
    // (a season already in the engine's form, as the checks' made-up old saves have, stays as it is)
    const S = raw.season, R = S.rounds.length;
    if (!S.stages) Object.assign(S, { league: raw.league, yi: S.idx ?? raw.idx, order: S.clubs, stages: [{ kind: 'rr', t: 0, legs: 2, made: true, slots: S.rounds.map((_, i) => i), ties: [], n0: 0 }], of: { 0: R }, ties: [], groups: [], tt: 0, po: [], cup: null, tier: {} });
    for (const f of S.fixtures) if (f.st == null) Object.assign(f, { t: 0, st: 0, k: f.r });
    raw.board.cup ??= null;
    raw.board.eu ??= null;
    raw.board.cc ??= {};
    Object.assign(raw, { v: 6, jobs: raw.jobs ?? [{ club: raw.club, league: raw.league, label: raw.seasons[0]?.label ?? S.label }], chem: raw.chem ?? {}, offers: raw.offers ?? [] });
    for (const x of raw.seasons) Object.assign(x, { club: x.club ?? raw.club, aimL: x.aimL ?? raw.board.aim.L, n: x.n ?? x.of });
    if (raw.phase === 'sacked' && raw.sacked) {
      const z = raw.sacked;
      Object.assign(z, { club: raw.club, league: raw.league, weeks: 0 });
      raw.seasons.push({ label: z.label, league: raw.league, club: raw.club, pos: z.pos, of: z.of, p: z.p, w: z.w, d: z.d, l: z.l, gf: z.gf, ga: z.ga, pts: z.pts, champion: null, scorers: [], minutes: [], settle: raw.settle, injuries: raw.injuries ?? 0, board: { aim: raw.board.aim.say, met: false, words: z.why }, sacked: true, aimL: raw.board.aim.L, n: z.of });
    }
  }
  if (raw.v === 6) {
    // v1.1 row 9: every club is where the pack has it (the divisions, c.divs, are made from the pack at the first
    // season's end that needs them), the coach in the top flight. The season in play keeps its relegation play-off
    // against the cup pool's stand-in; at its end the second tier's real club takes the stand-in's place and result
    // (worldEnd), and its second tier's season is played then (no S.other)
    raw.v = 7;
    raw.div ??= 1;
    raw.season.div ??= 1;
  }
  // v1.1 row 13: nobody at the other clubs out yet; their days are rolled from the day it opens
  if (raw.v === 7) Object.assign(raw, { v: 8, abs: raw.abs ?? { d: null, x: {} } });
  // v1.1 row 15: no yellows counted and nobody banned yet; the counts start with the next match
  if (raw.v === 8) raw.v = SCHEMA;
  argOld(raw.season);
  register(D, raw);
  // a man the pack no longer has leaves the squad and the team sheet
  for (const id of Object.keys(raw.players)) if (!who(D, id)) {
    delete raw.players[id];
    for (const [l, x] of Object.entries(raw.team.slots)) if (String(x) === id) delete raw.team.slots[l];
    raw.team.bench = raw.team.bench.map((x) => (String(x) === id ? null : x));
  }
  // a save from before stage 3b on the season's end page: its end is worked out (stage 2) and the summer's window opens,
  // unless the coach has agreed to move (stage 3c: the old club's summer is no longer his)
  if (raw.phase === 'season-end') { if (!raw.end) seasonEnd(D, raw); if (!raw.tw && !raw.move) openWindow(D, raw, 'summer'); }
  return raw;
}
