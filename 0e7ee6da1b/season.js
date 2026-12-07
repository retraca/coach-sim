// A season's shape (career stage 3c): every stage of the league's real format and the domestic cup on one calendar,
// and the step that plays the other matches up to the coach's next one, settles ties (extra time and shootouts) and
// makes the next stage or draws the next cup round once the one before is done. Plain data and pure functions over
// a context the career passes (scores, extra time and shootouts from club strength), so careercheck.mjs plays it
// headless. Formats: formats.js; cups: the pack's `cups` (tools/players/cup_squads.py). (P) published, (E) estimate.
import * as F from './formats.js';
import * as E from './europe.js';
import * as CC from './ccup.js';

const DAY_MS = 864e5;
export const dayOf = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
export const parts = (day) => { const t = new Date(day * DAY_MS); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), w: t.getUTCDay() }; };
/** FIFA's international windows, from the Monday players leave to the last match day (P: the men's international
 * match calendar 2023-2030, April 2026 version, research/11-international-breaks.md and 14 section 2). From 2026
 * September and October are one window of 16 days and up to four matches. Years past the published dates keep their
 * pattern (E, FIFA has published nothing after 2030): the Monday in 18-24 September for 16 days; the second Monday of
 * November, the Monday nearest 21 March and the first Monday of June for 9; in a Euro summer June's opens on the
 * tournament's release day, as 2024's and 2028's do (2032 E). No league round on their weekends. */
const WINDOW_DATES = [['2026-09-21', 16], ['2026-11-09', 9], ['2027-03-22', 9], ['2027-06-07', 9], ['2027-09-20', 16],
  ['2027-11-08', 9], ['2028-03-20', 9], ['2028-05-29', 9], ['2028-09-18', 16], ['2028-11-13', 9], ['2029-03-19', 9],
  ['2029-06-04', 9], ['2029-09-24', 16], ['2029-11-12', 9], ['2030-03-18', 9], ['2030-06-03', 9], ['2030-09-23', 16],
  ['2030-11-11', 9], ['2032-05-31', 9]];
const byYear = new Map();
/** The windows of calendar year y: [first day, last day] as day numbers. */
export function windowsOf(y) {
  if (!byYear.has(y)) {
    const mon = (m, d) => { const x = dayOf(y, m, d); return x + ((8 - parts(x).w) % 7); }; // the first Monday from m-d
    const mar = dayOf(y, 3, 21), near = mar + ((((1 - parts(mar).w + 7) % 7) + 3) % 7) - 3;
    const out = [[near, 9], [mon(6, 1), 9], [mon(9, 18), 16], [mon(11, 1) + 7, 9]].map(([a, n]) => [a, a + n - 1]);
    for (const [at, n] of WINDOW_DATES) {
      const [yy, mm, dd] = at.split('-').map(Number), a = dayOf(yy, mm, dd);
      if (yy !== y) continue;
      const i = out.findIndex(([x]) => Math.abs(x - a) < 40);
      out[i >= 0 ? i : out.length] = [a, a + n - 1];
    }
    byYear.set(y, out);
  }
  return byYear.get(y);
}
/** Whether a day falls in an international window. partial: a league that plays the first weekend of the 16-day window
 * and stops for the second (Liga MX and Argentina in 2026, P; research 4.3 and 4.4). */
export const inWindow = (day, partial = false) =>
  windowsOf(parts(day).y).some(([a, b]) => day >= a && day <= b && !(partial && b - a >= 15 && day < a + 7));
/** Whether a day falls in one of a league's breaks: [from, to] as month*100+day, every year, or with a third element
 * only in that year (a break of one season, such as the Brasileirão's for the 2027 Women's World Cup). */
export const inRanges = (day, list) => { const p = parts(day), md = p.m * 100 + p.d; return list.some(([a, b, y]) => (y == null || y === p.y) && (a <= b ? md >= a && md <= b : md >= a || md <= b)); };
const TABLE = new Set(['rr', 'split', 'groups', 'div']);

// ---------- the calendar ----------
/** Saturdays at 15:00 from the start, skipping international windows and winter breaks, with a few midweek rounds
 * (20:00) as the Premier League has (5 of 38), so some weeks give 3 days to recover instead of 7. windows: true, false
 * (plays through them) or 'partial' (inWindow). avoid(day): a day
 * the league keeps off (within two days of a cup match, E). rest: Saturdays a league with weeks to spare leaves free,
 * spread through the season (E). night(day): a day only a midweek round keeps off (a European night, P: the leagues keep
 * UEFA's weeks free of midweek rounds). */
/** No league or play-off match on 24 or 25 December (E: the game's leagues keep both days free; a round that would
 * fall on one moves a week on, a Boxing Day round left for later). */
const xmas = (day) => { const p = parts(day); return p.m === 12 && (p.d === 24 || p.d === 25); };
export function schedule(y, m, d, R, breaks, avoid = () => false, { mids = null, windows = true, rest = 0, night = () => false, dense = false } = {}) {
  let sat = dayOf(y, m, d);
  const blocked = (day) => (windows !== false && inWindow(day, windows === 'partial')) || inRanges(day, breaks);
  // later seasons open on the nearest Saturday, before a window rather than after it: weekdays drift a day a year,
  // and always moving on had a Bundesliga season open two weeks late
  sat += ((6 - parts(sat).w + 3) % 7) - 3;
  while (blocked(sat)) sat -= 7;
  const M = mids ?? Math.round((R * 5) / 38), mid = new Map();
  // midweek rounds from 30% to 90% of the season; a squeezed one (dense) from 15% to 95%, as a 46-round second tier
  // plays them from late September (E: the Championship's first around round 9)
  const [a0, w0] = dense ? [0.15, 0.8] : [0.3, 0.6];
  for (let i = 0; i < M; i++) mid.set(Math.round(R * (a0 + (w0 * (i + 0.5)) / M)), i);
  const off = new Set(Array.from({ length: rest }, (_, k) => Math.round((R * (k + 0.5)) / rest)));
  const out = [];
  for (let r = 0; r < R; r++) {
    if (mid.has(r) && r > 0 && (out[r - 1].hour === 15 || dense)) {
      // only between two league Saturdays, never just before an international window or a break, nor near a cup match;
      // one that cannot be played moves to the next round (dense: to the next round without one, so none is lost, as a
      // late season needs them all)
      const day = out[r - 1].day + (mid.get(r) % 2 ? 4 : 3);
      if (out[r - 1].hour === 15 && !blocked(sat) && !avoid(day) && !night(day) && !xmas(day)) { out.push({ day, hour: 20 }); if (off.has(r)) off.add(r + 1); continue; }
      let k = r + 1;
      while (dense && mid.has(k)) k++;
      mid.set(k, mid.get(r));
    }
    while (blocked(sat) || avoid(sat) || xmas(sat)) sat += 7;
    // a rest: the Saturday this round would have taken stays free
    if (off.has(r) && r > 0) { sat += 7; while (blocked(sat) || avoid(sat) || xmas(sat)) sat += 7; }
    out.push({ day: sat, hour: 15 });
    sat += 7;
  }
  return out;
}
/** Knockout weeks after the last round: a two-legged round on the Wednesday (20:00) and the Saturday, a single match on
 * the Saturday (E: the real play-offs mostly keep this rhythm). */
function koWeeks(last, legsList, breaks, avoid, windows = true, night = () => false) {
  const blocked = (day) => (windows !== false && inWindow(day, windows === 'partial')) || inRanges(day, breaks) || avoid(day) || xmas(day);
  let sat = last + ((6 - parts(last).w + 7) % 7 || 7);
  return legsList.map((legs) => {
    while (blocked(sat) || (legs === 2 && (avoid(sat - 3) || xmas(sat - 3) || night(sat - 3) || sat - 3 <= last + 2))) sat += 7;
    const out = legs === 2 ? [{ day: sat - 3, hour: 20 }, { day: sat, hour: 15 }] : [{ day: sat, hour: 15 }];
    last = sat;
    sat += 7;
    return out;
  });
}
/** A real cup date moved k years on, kept on its weekday (a Wednesday round stays a Wednesday). */
export function moved(s, k) {
  const [y, m, d] = s.split('-').map(Number), w0 = parts(dayOf(y, m, d)).w;
  let x = dayOf(y + k, m, d);
  x += ((w0 - parts(x).w + 10) % 7) - 3;
  return x;
}
let juneOf = null;
/** career.js hands over June's first call-up day of a year: its window's first day, or a summer tournament's release
 * day when that is earlier (intl.js knows the tournaments, and intl.js imports this file). */
export const setJune = (f) => { juneOf = f; };
/** A competition's real rounds ([[date, ...], ...] in order) moved k years on (moved). A last round in the four weeks
 * before June's first call-up day keeps its real distance to it, moved back whole weeks, and a round before a moved one
 * ends a week or more before it begins (E: UEFA's finals sit 2, 5 and 12 days before June's window from 2024 to 2027,
 * the leagues' cup finals before it too; kept on its weekday a year on, the 2030 Champions League final fell on the
 * World Cup's opening day). Returns [[day, ...], ...], the last round with its latest day as .last. */
export function movedRounds(rounds, k) {
  const out = rounds.map((r) => r.map((s) => moved(s, k))), day = (s) => dayOf(...s.split('-').map(Number));
  if (!juneOf || !out.length) return out;
  const fin = rounds.at(-1).at(-1), y = Number(fin.slice(0, 4)), a = juneOf(y), b = juneOf(y + k), gap = a - day(fin);
  if (a == null || b == null || gap < 0 || gap > 28) return out;
  let cap = b - gap;
  out.at(-1).last = cap;
  for (let i = out.length - 1; i >= 0; i--) {
    const over = out[i].at(-1) - cap;
    if (over <= 0) break;
    const w = 7 * Math.ceil(over / 7), last = out[i].last;
    out[i] = out[i].map((d) => d - w);
    if (last != null) out[i].last = last;
    if (i > 0) cap = out[i][0] - Math.min(7, day(rounds[i][0]) - day(rounds[i - 1].at(-1)));
  }
  return out;
}
/** MLS: the 2027 U.S. Open Cup runs April to October, past the sprint season (February to May), so the sprint has no
 * cup; from 2027/28 (July to May) the cup is played inside the season on these Wednesdays (E: the federation has not
 * said how the cup fits the new calendar). */
const MLS_CUP = ['2027-09-15', '2027-10-20', '2028-03-15', '2028-04-12', '2028-04-26'];
function cupPlan(def, league, yi) {
  if (!def?.name || !def.rounds?.length) return null;
  let shift = (def.shift ?? 0) + yi, rows = def.rounds;
  if (league === 'MLS') {
    if (yi === 0) return null;
    rows = rows.map((r, k) => [r[0], MLS_CUP[k] ?? r[1], ...r.slice(2)]);
    shift = yi - 1;
  }
  const days = movedRounds(rows.map((r) => [].concat(r[1])), shift);
  return rows.map(([name, , legs, et, pens, neutral, home], i) => ({ name, legs, et, pens, neutral, home, days: [...days[i]], last: days[i].last }));
}
/** A cup plan with each round's days moved off the European nights (`near`: within two days of one), by a day at
 * a time, later first, up to a week; a two-legged round keeps its first leg three or more days before its second, and
 * a final near June stays on or before its latest day (movedRounds). */
function clearOf(cup, near) {
  if (!cup) return cup;
  return cup.map((r) => {
    const days = [];
    for (const d of r.days) {
      const after = days.at(-1) ?? -Infinity;
      const k = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7].find((j) => !near(d + j) && d + j - after >= 3 && d + j <= (r.last ?? Infinity));
      days.push(d + (k ?? 0));
    }
    return { ...r, days };
  });
}
/** How many rounds a table stage takes. */
function countOf(st, clubs) {
  const rr = (k, legs) => (k % 2 ? k : k - 1) * legs;
  if (st.kind === 'rr') return st.part ? st.part[1] - st.part[0] : rr(clubs.length, st.legs);
  if (st.kind === 'split') return Math.max(...st.groups.map(([, k]) => rr(k, st.legs)));
  return F.stageRounds(st, clubs).rounds.length;
}

// ---------- the plan ----------
/** A season: o = { league, yi (the league's season index from the career's first), clubs (the dice's order), meta
 * (career.js LEAGUES: start, legs, breaks), cup (the pack's cup, or null), po (second-tier clubs for relegation
 * play-offs, best first), enter (the cup's entrants per round: [[club, ...], ...]), eu (the European cup the coach's
 * club plays, career.js: { key, name, clubs in pot order, assoc, coef, pots, per, lp: [[day, ...] a matchday], ko: { po,
 * r16, qf, sf: [[day, ...] a leg], final: [[day]] }, draw: [[home, away, matchday, day]] or null to draw it }), cc (the
 * club cups outside Europe, career.js ccFor: { comps: [ccup.js make's spec with stages [{ key, name, legs, days: [[day,
 * ...] a leg or matchday] }]], days: the nights of the coach's club's cups, his region's } or null) }. */
export function plan(o) {
  // o.stages: a second tier's season (career.js): its table, then its promotion play-offs ('up' below)
  const stages = o.stages ? o.stages.map((s) => ({ t: 0, ...s })) : F.stagesOf(o.league, o.yi, o.meta.legs ?? 2).filter((s) => s.kind !== 'po' || (o.po?.length ?? 0) >= s.places.length);
  const [y, m, d] = F.startOf(o.league, o.yi, o.meta.start), breaks = o.meta.breaks ?? [];
  // the European nights keep the league's midweek rounds off, never its Saturdays; the other continents' cups' nights
  // keep only the cup's rounds off: their leagues play their midweek rounds and move a cup club's match (ccMove below;
  // the Brasileirão's 38 rounds by early December, P)
  const eu = o.eu ?? null, euDays = eu ? [...eu.lp.flat(), ...Object.values(eu.ko).flat(2)] : [], ccDays = o.cc?.days ?? [];
  const night = (day) => euDays.some((x) => Math.abs(x - day) <= 2), cupNight = (day) => night(day) || ccDays.some((x) => Math.abs(x - day) <= 2);
  // and the cup's rounds: a round within two days of a European night moves to the nearest day three or more from
  // every night, later first, its legs kept in order (E: a federation moves a European club's tie; the real dates put
  // 26 cup matches of 22 of the 80 European clubs within two days of a night, Slavia's and Plzen's Czech Cup on the night)
  const cup = clearOf(cupPlan(o.cup, o.league, o.yi), cupNight), cupDays = cup ? cup.flatMap((r) => r.days) : [];
  const avoid = (day) => cupDays.some((x) => Math.abs(x - day) <= 2);
  // the league's real span (career.js LEAGUES end): its first run of table rounds ends near its real last day, not as
  // soon as the Saturdays allow (v1 QA: the Primeira Liga ended on 20 March, Ligue 1 on 10 April, the Premier League
  // on 1 May with 10 midweek rounds)
  const span = o.meta.end ? dayOf(...o.meta.end.split('-').map(Number)) - dayOf(...o.meta.start.split('-').map(Number)) : null;
  const raw = [], add = (s) => raw.push(s) - 1;
  let last = null;
  for (let i = 0; i < stages.length;) {
    const st = stages[i];
    if (TABLE.has(st.kind)) {
      // a run of table stages on one calendar (the split follows on the next Saturday); a stage with its own start
      // (the Clausura) begins a new run
      let j = i;
      const R = [];
      while (j < stages.length && TABLE.has(stages[j].kind) && (j === i || !stages[j].start)) R.push(countOf(stages[j++], o.clubs));
      let at = [y, m, d];
      if (st.start && last != null) {
        const [mm, dd] = st.start.split('-').map(Number), p = parts(last);
        at = dayOf(p.y, mm, dd) > last ? [p.y, mm, dd] : [p.y + 1, mm, dd];
      }
      // cup weekends push league Saturdays on: more league rounds move midweek until the run ends no later than its
      // real last day, or than it would without the cup where that is not known (the real leagues do the same; E how
      // many). With a real last day, midweek rounds come only as needed, and weeks to spare become free Saturdays
      const nR = R.reduce((s, x) => s + x, 0), opt = { mids: st.mids, windows: st.windows ?? true, night };
      const target = span != null && i === 0 ? dayOf(...at) + span : null;
      const end0 = target ?? schedule(...at, nR, breaks, () => false, opt).at(-1).day;
      let M = opt.mids ?? (target != null ? 0 : Math.round((nR * 5) / 38)), cal = schedule(...at, nR, breaks, avoid, { ...opt, mids: M });
      while (cal.at(-1).day > end0 && M < nR / 3) cal = schedule(...at, nR, breaks, avoid, { ...opt, mids: ++M });
      // a run past June's first call-up day (a week before it when a play-off follows: a tournament inside the season,
      // the World Cup of January 2035; a club in Europe whose nights and cup days leave too few weeks) plays up to half
      // its rounds midweek; a later season may open one or two weeks early; it ends by its real last day if it can, else
      // up to two weeks late (E: Qatar 2022's leagues opened up to two weeks early, played more midweek rounds and ended
      // one to two weeks late, before June's window, P). The first season keeps its real first day; a season played in
      // one calendar year (the Brasileirão) is not one of these.
      // the stages after the run (a relegation play-off, a second tier's promotion play-offs) take the days they would
      // take after its last round, kept off the cup's own days only (as a late play-off is, below)
      const tailOf = (L) => {
        let x = L;
        for (const s of stages.slice(j)) {
          if (TABLE.has(s.kind)) break;
          x = koWeeks(x, s.kind === 'po' ? [2] : s.legs, breaks, (day) => cupDays.includes(day), s.kind === 'po' || s.kind === 'up' ? false : s.windows ?? true, night).at(-1).at(-1).day;
        }
        return x - L;
      };
      // the latest last round that leaves the stages after it their days before June's call-up (a cup final in the
      // way costs them a week)
      const J = target != null && juneOf ? juneOf(parts(end0).y) : null;
      let cap = J == null || end0 > J + 28 ? null : J - 1;
      for (let i = 0; cap != null && i < 120 && cap + tailOf(cap) > J - 1; i++) cap--;
      const squeeze = cap != null && cal.at(-1).day > cap;
      if (squeeze) {
        const e1 = Math.min(end0, cap), e2 = Math.max(e1, Math.min(cap, end0 + 14));
        let best = cal;
        search: for (const end of [e1, e2]) for (const early of o.yi > 0 ? [0, 7, 14] : [0]) {
          const p0 = parts(dayOf(...at) - early);
          for (let k = M; k <= nR / 2; k++) {
            const t = schedule(p0.y, p0.m, p0.d, nR, breaks, avoid, { ...opt, mids: k, dense: true });
            if (t.at(-1).day < best.at(-1).day) best = t;
            if (t.at(-1).day <= end) { best = t; M = k; break search; }
          }
        }
        cal = best;
      }
      // free Saturdays where the weeks allow, up to the real last day (and the day the play-offs that follow need)
      for (let k = target != null && !squeeze ? Math.floor(((cap != null ? Math.min(target, cap) : target) - cal.at(-1).day) / 7) : 0; k > 0; k--) {
        const t = schedule(...at, nR, breaks, avoid, { ...opt, mids: M, rest: k });
        if (t.at(-1).day <= (cap != null ? Math.min(target, cap) : target)) { cal = t; break; }
      }
      let k = 0;
      for (let s = i; s < j; s++) stages[s].slots = cal.slice(k, (k += R[s - i])).map(add);
      last = cal.at(-1).day;
      i = j;
    } else {
      // a relegation play-off comes straight after the last round, as the leagues play theirs before June's
      // international window (Bundesliga 27 and 31 May 2027, P); with the leagues' real last days it fell on 19 June
      const legs = st.kind === 'po' ? [2] : st.legs, wins = st.kind === 'po' || st.kind === 'up' ? false : st.windows ?? true;
      let wk = koWeeks(last, legs, breaks, avoid, wins, night);
      // a play-off the cup's last rounds push into June's call-up days is played beside them, kept off their days only
      // (E: few clubs in a relegation play-off are in a cup final; the Swiss and Russian ones fell in June's window)
      const J = (st.kind === 'po' || st.kind === 'up') && juneOf ? juneOf(parts(wk.at(-1).at(-1).day).y) : null;
      if (J != null && wk.at(-1).at(-1).day >= J) {
        const t = koWeeks(last, legs, breaks, (day) => cupDays.includes(day), wins, night);
        if (t.at(-1).at(-1).day < wk.at(-1).at(-1).day) wk = t;
      }
      st.slots = wk.map((legs) => legs.map(add));
      last = wk.at(-1).at(-1).day;
      i++;
    }
  }
  const cupRounds = cup?.map((r) => ({ ...r, slots: r.days.map((day) => add({ day, hour: [0, 5, 6].includes(parts(day).w) ? 15 : 20 })), ties: [], days: undefined }));
  // Europe: a slot for each night (20:00), a Sunday beside each league Saturday two days after a European Thursday, for
  // the clubs that played then, and a Wednesday beside each midweek round two days after such a Sunday (sundays below)
  const euSlots = eu && { lp: eu.lp.map((ds) => ds.map((day) => add({ day, hour: 20 }))), ko: Object.fromEntries(Object.entries(eu.ko).map(([k, legs]) => [k, legs.map((ds) => ds.map((day) => add({ day, hour: 20 })))])) };
  const sun = {}, wed = {}, thu = new Set(euDays.filter((x) => parts(x).w === 4));
  if (eu) for (const st of stages) if (TABLE.has(st.kind)) for (const i of st.slots) {
    if (raw[i].hour === 15 && thu.has(raw[i].day - 2)) sun[i] = add({ day: raw[i].day + 1, hour: 15 });
    else if (raw[i].hour === 20 && thu.has(raw[i].day - 5)) wed[i] = add({ day: raw[i].day + 1, hour: 20 });
  }
  // the other continents' cups: a slot for each night (20:00), and beside each league round within two days of one
  // the days up to four either side it could move to (ccMove), out of the windows and breaks (a day another round
  // uses is fine: ccMove keeps each club's matches apart)
  const ccSlots = (o.cc?.comps ?? []).map((U) => U.stages.map((s) => s.days.map((ds) => ds.map((day) => add({ day, hour: 20 })))));
  const ccAll = (o.cc?.comps ?? []).flatMap((U) => U.stages.flatMap((s) => s.days.flat())), alt = {};
  if (ccAll.length) {
    const free = (day) => !inWindow(day) && !inRanges(day, breaks);
    // the table rounds and the league's own knockouts (Argentina's and Liga MX's play-offs) alike
    for (const st of stages) for (const i of st.slots.flat(2)) {
      const d0 = raw[i].day;
      if (alt[i] || !ccAll.some((x) => Math.abs(x - d0) <= 2)) continue;
      // last resorts, in order: a day in an international window (the men away miss it, as MLS plays through
      // windows), then up to a week either side, then up to two weeks on (the Brasileirão puts a match back weeks, E)
      const near = [1, -1, 2, -2, 3, -3, 4, -4], far = [5, -5, 6, -6, 7, -7, 8, 9, 10, 11, 12, 13, 14];
      const ks = [...near.filter((k) => free(d0 + k)), ...near.filter((k) => !free(d0 + k) && !inRanges(d0 + k, breaks)), ...far.filter((k) => free(d0 + k))];
      alt[i] = ks.map((k) => add({ day: d0 + k, hour: [0, 5, 6].includes(parts(d0 + k).w) ? 15 : 20 }));
    }
  }
  // one calendar in time order: fixtures point at a slot by index
  const order = raw.map((s, i) => [s.day * 24 + s.hour, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), at = new Map(order.map(([, i], k) => [i, k]));
  const re = (x) => (Array.isArray(x) ? x.map(re) : at.get(x));
  for (const st of stages) st.slots = re(st.slots);
  for (const r of cupRounds ?? []) r.slots = re(r.slots);
  const cc = o.cc?.comps?.length ? o.cc.comps.map((U, j) => CC.make(U, U.stages.map((s, si) => ({ ...s, slots: re(ccSlots[j][si]) })))) : null;
  // a round's number inside its table, for "Round 5 of 38": the run's rounds counted on
  const of = {};
  for (const st of stages) if (TABLE.has(st.kind)) { st.n0 = of[st.t] ?? 0; of[st.t] = st.n0 + st.slots.length; }
  const S = {
    league: o.league, yi: o.yi, clubs: [...o.clubs].sort(), order: o.clubs, rounds: order.map(([, i]) => raw[i]), stages: stages.map((s) => ({ ...s, made: false, ties: [] })), of,
    fixtures: [], ties: [], groups: [], tt: 0, po: (o.po ?? []).slice(0, 3), up: o.up ?? null,
    cup: cupRounds ? { name: o.cup.name, venue: o.cup.venue ?? null, rounds: cupRounds, enter: o.enter ?? [], at: 0, bye: [], done: false, winner: null } : null,
    eu: eu ? { key: eu.key, name: eu.name, venue: eu.venue ?? null, clubs: eu.clubs, assoc: eu.assoc, coef: eu.coef ?? {}, str: eu.str ?? {}, pots: eu.pots, per: eu.per, draw: eu.draw ?? null,
      lp: re(euSlots.lp), ko: Object.fromEntries(Object.entries(euSlots.ko).map(([k, v]) => [k, re(v)])), sun: Object.fromEntries(Object.entries(sun).map(([a, b]) => [at.get(Number(a)), at.get(b)])),
      wed: Object.fromEntries(Object.entries(wed).map(([a, b]) => [at.get(Number(a)), at.get(b)])),
      made: false, at: 0, lpFx: [], table: null, ties: [], done: false, winner: null } : null,
    cc, alt: cc ? Object.fromEntries(Object.entries(alt).map(([a, b]) => [at.get(Number(a)), re(b)])) : null, ccStuck: [],
  };
  return S;
}

// ---------- reading it ----------
const when = (S, f) => S.rounds[f.r].day * 24 + S.rounds[f.r].hour;
/** A club's next unplayed match (league, knockout or cup), earliest first; null when it has none made yet. */
export function nextOf(S, club) {
  let best = null, bt = Infinity;
  S.fixtures.forEach((f, i) => { if (!f.s && (f.h === club || f.a === club)) { const t = when(S, f); if (t < bt) { bt = t; best = i; } } });
  return best == null ? null : { i: best, f: S.fixtures[best] };
}
/** What a match is, in words: "Round 5 of 38", "Apertura Liguilla, semi-final, second leg", "FA Cup, fourth round". */
export function whatOf(S, f) {
  const leg = (T) => (T && S.fixtures[T.fx[0]] !== f && T.fx.length > 1 ? ', second leg' : T?.fx.length > 1 ? ', first leg' : '');
  if (f.cup != null) { const T = S.ties[f.tie]; return `${S.cup.name}, ${S.cup.rounds[f.cup].name.toLowerCase()}${leg(T)}`; }
  if (f.cc) return CC.whatOf(S, S.cc.find((U) => U.key === f.cc), f);
  if (f.eu) return f.md != null ? `${S.eu.name}, league phase, matchday ${f.md + 1} of ${S.eu.lp.length}` : f.k === 4 ? `${S.eu.name} final` : `${S.eu.name}, ${EU_ROUND[f.k]}${leg(S.ties[f.tie])}`;
  const st = S.stages[f.st];
  if (st.kind === 'po') return `Relegation play-off${leg(S.ties[f.tie])}`;
  if (st.kind === 'up') return `${upRound(st, f.k)}${leg(S.ties[f.tie])}`;
  if (st.kind === 'ko') return `${st.name}, ${st.rounds[f.k]}${leg(S.ties[f.tie])}`;
  const n = st.n0 + f.k + 1, of = S.of[st.t];
  return `Round ${n} of ${of}${st.name && (st.kind === 'split' || S.stages.some((x, i) => i !== f.st && TABLE.has(x.kind) && x.t !== st.t)) ? ` (${st.name})` : ''}`;
}
/** The league table that counts now: the current tournament's (Apertura or Clausura), split into its groups once the
 * league has split. */
export const tableOf = (S) => F.standings(S, S.tt);
/** The season's ranking table: one table, or the year's aggregate for leagues of two tournaments (E: Liga MX and
 * Argentina rank a year by it for their own purposes, P, so a coach's season is read the same way). */
export const yearTable = (S) => (S.stages.some((s) => (s.t ?? 0) > 0) ? F.aggregate(S) : F.standings(S, 0));
/** The play-off and cup winners of a finished season: [what, club]. */
export function winners(S) {
  const out = [];
  for (const st of S.stages) if (st.kind === 'ko' && st.ties.length === st.slots.length) { const T = S.ties[st.ties.at(-1)[0]]; if (T?.w) out.push([st.name, T.w]); }
  if (S.cup?.winner) out.push([S.cup.name, S.cup.winner]);
  if (S.eu?.winner) out.push([S.eu.name, S.eu.winner]);
  for (const U of S.cc ?? []) if (U.winner) out.push([U.name, U.winner]);
  return out;
}
/** How far a club went in the cup: the index of the round it went out in, the round count when it won it, null when it
 * was never in. */
export function cupRun(S, club) {
  const C = S.cup;
  if (!C) return null;
  if (C.winner === club) return C.rounds.length;
  for (let k = C.rounds.length - 1; k >= 0; k--) for (const i of C.rounds[k].ties) { const T = S.ties[i]; if (T.hi === club || T.lo === club) return T.w && T.w !== club ? k : k + (T.w ? 1 : 0); }
  return C.enter.some((xs) => xs.includes(club)) ? 0 : null;
}

// ---------- making stages and draws ----------
function addFx(S, f) { S.fixtures.push({ s: null, ...f }); return S.fixtures.length - 1; }
function makeTable(S, si, clubs) {
  const st = S.stages[si];
  let order = clubs;
  if (st.kind === 'split') order = F.standings(S, st.t).map((r) => r.club);
  const { rounds, groups } = F.stageRounds(st, clubs, order);
  if (groups) S.groups.push({ t: st.t, kind: st.kind, groups, si });
  rounds.forEach((pairs, k) => pairs.forEach(([h, a]) => addFx(S, { r: st.slots[k], h, a, t: st.t, st: si, k })));
  S.tt = st.t;
}
/** A knockout tie: hi is the higher seed, at home in the second leg (or the one match); fx its fixtures. */
function addTie(S, tie, legs, slots, base) {
  const T = S.ties.push({ ...tie, fx: [], w: null }) - 1, { hi, lo } = tie;
  const fx = legs === 2 ? [[lo, hi], [hi, lo]] : [[hi, lo]];
  fx.forEach(([h, a], l) => S.ties[T].fx.push(addFx(S, { ...base, r: slots[l], h, a, tie: T, ...(tie.n && l === legs - 1 ? { n: 1 } : {}) })));
  return T;
}
function makeKo(S, si, k, pairs) {
  const st = S.stages[si], legs = st.legs[k], last = k === st.slots.length - 1;
  st.ties[k] = pairs.map(([hi, lo]) => addTie(S, { hi, lo, et: Boolean(st.et?.[k]), pens: Boolean(st.et?.[k]), st: si, k, ...(st.neutral && last ? { n: 1 } : {}) }, legs, st.slots[k], { t: st.t, st: si, k }));
}
function makeStage(S, si, clubs) {
  const st = S.stages[si];
  st.made = true;
  if (TABLE.has(st.kind)) return makeTable(S, si, clubs);
  if (st.kind === 'ko') {
    const g = S.groups.filter((x) => x.t === st.t && x.kind !== 'split').at(-1)?.groups ?? null, seeds = F.koSeeds(st, S, g);
    st.seeds = seeds.flat();
    return makeKo(S, si, 0, F.bracket(seeds));
  }
  // the relegation play-off: the club at each place against a second-tier club, the top-flight club at home in the
  // second leg (E), extra time and penalties (P)
  if (st.kind === 'up') {
    // a second tier's promotion play-offs: the clubs its rules let go up (reserve sides pass their place on, P)
    const res = new Set(S.up?.reserve ?? []);
    st.elig = F.standings(S, st.t).map((r) => r.club).filter((x) => !res.has(x));
    return makeUp(S, si, 0);
  }
  const tb = F.standings(S, st.t);
  st.ties[0] = st.places.map((p, j) => addTie(S, { hi: tb[p - 1].club, lo: S.po[j], et: true, pens: true, st: si, k: 0 }, 2, st.slots[0], { t: st.t, st: si, k: 0 }));
}
/** A round of a second tier's promotion play-offs (tiers.js TIERS ladder, then the top flight's relegation play-off when
 * its rules have one): a number is a place among the clubs that may go up, 'wK' the round before's tie K's winner, 'TP'
 * the top flight's club at place P (S.up.top, its season played from strength, career.js). The higher-placed club, or
 * the top flight's, is at home in the one match or the second leg; a round without extra time sends it through on a
 * level tie (P where the rules say so, tiers.js). */
function makeUp(S, si, k) {
  const st = S.stages[si], r = st.rounds[k], prev = k > 0 ? st.ties[k - 1].map((i) => S.ties[i]) : [], last = k === st.rounds.length - 1;
  const ref = (v) => (typeof v === 'number' ? st.elig[v - 1] : v[0] === 'T' ? S.up?.top?.[Number(v.slice(1)) - 1] : prev[Number(v.slice(1))]?.w);
  const at = (x) => { const i = st.elig.indexOf(x); return i < 0 ? -1 : i; };
  st.ties[k] = [];
  for (const [a, b] of r.ties) {
    let x = ref(a), y = ref(b);
    if (!x || !y) continue;
    if (at(x) >= 0 && at(y) >= 0 ? at(y) < at(x) : at(x) >= 0) [x, y] = [y, x];
    st.ties[k].push(addTie(S, { hi: x, lo: y, et: r.et, pens: r.et, st: si, k, ...(r.n && last ? { n: 1 } : {}) }, r.legs, st.slots[k], { t: st.t, st: si, k }));
  }
}
/** An 'up' round in words. */
export function upRound(st, k) {
  const r = st.rounds[k], lad = st.rounds.filter((x) => !x.po).length;
  if (r.po) return 'Promotion and relegation play-off';
  return `Promotion play-offs, ${k === lad - 1 ? 'final' : r.ties.length === 2 && k === lad - 2 ? 'semi-final' : `round ${k + 1}`}`;
}
const stageDone = (S, si) => {
  const st = S.stages[si];
  if (!st.made) return false;
  if (TABLE.has(st.kind)) return S.fixtures.every((f) => f.st !== si || f.tie != null || f.s);
  return st.ties.length === st.slots.length && st.ties.every((r) => r.every((i) => S.ties[i].w));
};
/** A cup round's draw: the survivors and this round's entrants, as many ties as bring the next round to its size (the
 * rest through on a bye, at random, E), the venue by the cup's rule. */
function drawCup(S, k, clubs, ctx) {
  const C = S.cup, R = C.rounds.length, r = C.rounds[k], a = [...clubs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(ctx.rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  // each round's full size, back from the final's two: the winners of round k and round k+1's entrants fill round k+1
  const late = (j) => C.enter[j]?.length ?? 0, N = [2];
  for (let j = R - 2; j >= 0; j--) N.unshift(2 * Math.max(1, N[0] - late(j + 1)));
  const target = k === R - 1 ? 1 : N[k + 1] - late(k + 1), n = Math.max(0, Math.min(Math.floor(a.length / 2), a.length - target));
  C.bye = a.slice(2 * n);
  for (let i = 0; i < n; i++) {
    let [x, y] = [a[2 * i], a[2 * i + 1]];
    const tx = ctx.tier(x), ty = ctx.tier(y);
    // lower: the lower-division club hosts; higher: the stronger club hosts; drawn: the first out of the hat
    if (r.home === 'lower' && tx !== ty && tx < ty) [x, y] = [y, x];
    if (r.home === 'higher' && (ty < tx || (ty === tx && (ctx.str[y] ?? 0) > (ctx.str[x] ?? 0)))) [x, y] = [y, x];
    // the tie's hi is the club at home in the one match or the second leg
    const [hi, lo] = r.legs === 2 ? [y, x] : [x, y];
    r.ties.push(addTie(S, { hi, lo, et: Boolean(r.et), pens: Boolean(r.pens), cup: k, ...(r.neutral ? { n: 1 } : {}) }, r.legs, r.slots, { cup: k }));
  }
  C.at = k + 1;
}
/** Makes whatever the matches played so far allow: the next stage, the next knockout round, the next cup draw, the
 * European cup's next round; then moves the league matches that follow a European Thursday to the Sunday. */
function generate(S, ctx) {
  const made = makeNext(S, ctx);
  if (made && S.eu) sundays(S);
  if (made && S.cc) ccMove(S);
  return made;
}
/** A league match two days or less from a night one of its clubs plays in the other continents' cups moves to the
 * nearest day (a day later first, up to a week either side or two weeks on, plan's alt) three or more days from both
 * clubs' nights and two or more from their other matches where a day allows, else one or more (E: the Brasileirão, Liga MX, MLS and the J1 League move a cup club's match;
 * research 13 section 5); never to a day already played, past the next stage's or round's first day, or across its
 * tie's other leg. One with no such day takes the day furthest from both clubs' matches, listed in S.ccStuck. */
function ccMove(S) {
  const dayOf = (f) => S.rounds[f.r].day, by = new Map();
  for (const f of S.fixtures) for (const x of [f.h, f.a]) { if (!by.has(x)) by.set(x, []); by.get(x).push(f); }
  // three days from a continental night, and from the clubs' other matches where a day allows, else two
  const clash = (f, d, gap) => [f.h, f.a].some((x) => by.get(x).some((g) => g !== f && Math.abs(dayOf(g) - d) <= (g.cc ? 2 : gap)));
  // never to a day already played: a stage made mid-season (the ACL Elite's semi-finals) moves matches only forward
  const now = Math.max(-Infinity, ...S.fixtures.filter((f) => f.s).map(dayOf));
  const first = (sl) => Math.min(...sl.flat(2).map((r) => S.rounds[r].day));
  const bound = (f) => {
    const st = S.stages[f.st], T = f.tie != null ? S.ties[f.tie] : null, nx = S.stages[f.st + 1]?.slots;
    const later = T ? T.fx.map((j) => S.fixtures[j]).filter((g) => g !== f && dayOf(g) > S.rounds[f.r0 ?? f.r].day).map(dayOf) : [];
    const next = T && st.slots.length > T.k + 1 ? first(st.slots.slice(T.k + 1)) : nx ? first(nx) : Infinity;
    return Math.min(next, ...later);
  };
  S.fixtures.forEach((f, i) => {
    if (f.s || f.cc || f.eu || f.cup != null || (f.tie != null && S.ties[f.tie].st == null)) return;
    const r0 = f.r0 ?? f.r, alts = S.alt[r0];
    if (!alts || ![f.h, f.a].some((x) => by.get(x).some((g) => g.cc && Math.abs(dayOf(g) - dayOf(f)) <= 2))) return;
    // and in its place: before the next stage (drawn when this one ends) or a tie's next round, between a tie's legs
    const lo = Math.max(now, ...(f.tie != null ? S.ties[f.tie].fx.map((j) => S.fixtures[j]).filter((g) => g !== f && dayOf(g) < S.rounds[r0].day).map(dayOf) : [])), hi = bound(f);
    const rs = [r0, ...alts].filter((r) => S.rounds[r].day > now && (r === r0 || (S.rounds[r].day > lo && S.rounds[r].day < hi))), r = rs.find((r) => !clash(f, S.rounds[r].day, 2)) ?? rs.find((r) => !clash(f, S.rounds[r].day, 1));
    if (r != null) { if (r !== f.r) { f.r0 = r0; f.r = r; } return; }
    // no day clear: the day furthest from the clubs' nearest match (a night counting a day nearer), never a day it
    // shares with another, listed as stuck
    const room = (d) => Math.min(...[f.h, f.a].flatMap((x) => by.get(x).filter((g) => g !== f).map((g) => Math.abs(dayOf(g) - d) - (g.cc ? 1 : 0))));
    if (!rs.length) return;
    const best = rs.reduce((b, r) => (room(S.rounds[r].day) > room(S.rounds[b].day) ? r : b), rs[0]);
    if (best !== f.r) { f.r0 = r0; f.r = best; }
    if (!S.ccStuck.includes(i)) S.ccStuck.push(i);
  });
}
function makeNext(S, ctx) {
  for (let si = 0; si < S.stages.length; si++) {
    const st = S.stages[si];
    if (!st.made) { if (si > 0 && !stageDone(S, si - 1)) break; makeStage(S, si, S.order); return true; }
    if (st.kind === 'ko' && st.ties.length < st.slots.length) {
      const cur = st.ties.at(-1).map((i) => S.ties[i]);
      if (!cur.every((T) => T.w)) break;
      const seed = (x) => st.seeds.indexOf(x);
      makeKo(S, si, st.ties.length, F.nextPairs(cur.map((T) => T.w), seed));
      return true;
    }
    if (st.kind === 'up' && st.ties.length < st.slots.length) {
      if (!st.ties.at(-1).every((i) => S.ties[i].w)) break;
      makeUp(S, si, st.ties.length);
      return true;
    }
    if (!stageDone(S, si)) break;
  }
  const C = S.cup;
  if (C && !C.done) {
    const k = C.at, prev = k > 0 ? C.rounds[k - 1].ties.map((i) => S.ties[i]) : [];
    if (prev.every((T) => T.w)) {
      const alive = [...C.bye, ...prev.map((T) => T.w)];
      if (k === C.rounds.length) { C.done = true; C.winner = alive[0] ?? null; return true; }
      drawCup(S, k, [...alive, ...(C.enter[k] ?? [])], ctx);
      return true;
    }
  }
  if (S.eu && euStep(S, ctx)) return true;
  for (const U of S.cc ?? []) if (CC.step(S, U, ctx, CC_H, S.cc)) return true;
  return false;
}
const CC_H = { addFx, addTie };

// ---------- the European cup (europe.js formats; research/10) ----------
/** The knockout rounds after the league phase, by the tie's k. */
export const EU_ROUND = ['knockout play-off', 'round of 16', 'quarter-final', 'semi-final', 'final'];
export const EU_ROUNDS = ['knockout play-offs', 'round of 16', 'quarter-finals', 'semi-finals', 'final'];
const EU_KEY = ['po', 'r16', 'qf', 'sf', 'final'];
/** A European tie: two legs with extra time and penalties (no away goals, P), the final one match on neutral ground; a
 * round's ties spread over its nights in turn (the Champions League's Tuesday and Wednesday). */
function euTie(S, U, k, j, hi, lo, extra = {}) {
  const legs = k === 4 ? 1 : 2, slots = U.ko[EU_KEY[k]].map((ds) => ds[j % ds.length]);
  return addTie(S, { hi, lo, et: true, pens: true, eu: U.key, k, ...(k === 4 ? { n: 1 } : {}), ...extra }, legs, slots, { eu: U.key, k });
}
/** The European cup's next step: the league phase's fixtures (the real draw, or one drawn by UEFA's rules), then once
 * its last matchday is in, the table and the knockout play-offs (9th-24th), the round of 16 with the bracket, and the
 * rounds to the final, whose winners keep the better place in the bracket (P: a club that knocks out a seed takes
 * its place, and the better place hosts the second leg). */
function euStep(S, ctx) {
  const U = S.eu;
  if (U.done) return false;
  if (!U.made) {
    U.made = true;
    let rows = U.draw;
    if (!rows) {
      const fx = E.drawLeague(ctx.rnd, U.clubs.map((name) => ({ name, assoc: U.assoc[name] })), { pots: U.pots, per: U.per });
      const md = fx && E.matchdays(ctx.rnd, U.clubs.length, fx, U.lp.length);
      if (!md) throw new Error(`no ${U.name} draw`);
      rows = fx.map(([h, a], k) => [U.clubs[h], U.clubs[a], md[k], null]);
    }
    const turn = U.lp.map(() => 0);
    for (const [h, a, md, day] of rows) {
      const ds = U.lp[md], r = (day != null ? ds.find((x) => S.rounds[x].day === day) : null) ?? ds[turn[md]++ % ds.length];
      U.lpFx.push(addFx(S, { r, h, a, eu: U.key, md }));
    }
    return true;
  }
  if (U.at === 0) {
    const fx = U.lpFx.map((i) => S.fixtures[i]);
    if (fx.some((f) => !f.s)) return false;
    U.table = E.phaseTable(U.clubs, fx, U.coef).map((r) => r.club);
    U.ties[0] = E.playoffTies(ctx.rnd, U.table).map((t, j) => euTie(S, U, 0, j, t.hi, t.lo, { band: t.band }));
    U.at = 1;
    return true;
  }
  const cur = U.ties[U.at - 1].map((i) => S.ties[i]);
  if (!cur.every((T) => T.w)) return false;
  if (U.at === 5) { U.done = true; U.winner = cur[0].w; return true; }
  if (U.at === 1) {
    const br = E.bracketOf(ctx.rnd, E.r16Ties(ctx.rnd, U.table, cur.map((T) => ({ club: T.w, band: T.band }))));
    U.ties[1] = br.map((t, j) => euTie(S, U, 1, j, t.hi, t.lo, { pos: t.pos }));
  } else {
    U.ties[U.at] = [];
    for (let j = 0; j < cur.length; j += 2) {
      const [p, q] = cur[j].pos <= cur[j + 1].pos ? [cur[j], cur[j + 1]] : [cur[j + 1], cur[j]];
      U.ties[U.at].push(euTie(S, U, U.at, j / 2, p.w, q.w, { pos: p.pos }));
    }
  }
  U.at++;
  return true;
}
/** A league club that played a European match on a Thursday plays its next league match on the Sunday (E: the leagues
 * move them, as the Premier League and the Primeira Liga do; the Saturday gave 43 hours' rest), and a midweek match
 * two days after that Sunday moves to the Wednesday when both clubs are clear of other matches within two days of it
 * (E: the Premier League's Europa League clubs play the midweek round's Wednesday; the Tuesday gave two days). */
function sundays(S) {
  const U = S.eu, days = new Map(), dayOf = (f) => S.rounds[f.r].day;
  if (!Object.keys(U.sun).length) return;
  for (const f of S.fixtures) for (const x of [f.h, f.a]) { if (!days.has(x)) days.set(x, []); days.get(x).push(f); }
  const near = (f, d, k) => [f.h, f.a].some((x) => (days.get(x) ?? []).some((g) => g !== f && Math.abs(dayOf(g) - d) <= k && (k > 0 || g.eu)));
  for (const f of S.fixtures) {
    if (f.s || f.eu || f.cup != null || U.sun[f.r] == null) continue;
    if (near(f, dayOf(f) - 2, 0)) f.r = U.sun[f.r];
  }
  for (const f of S.fixtures) {
    const w = U.wed?.[f.r];
    if (f.s || f.eu || f.cup != null || w == null) continue;
    const d = dayOf(f), two = [f.h, f.a].some((x) => (days.get(x) ?? []).some((g) => g !== f && dayOf(g) === d - 2));
    if (two && !near(f, S.rounds[w].day, 2)) f.r = w;
  }
}
/** The league phase's table so far (europe.js: UEFA's tie-breakers). */
export const euTable = (S) => E.phaseTable(S.eu.clubs, S.eu.lpFx.map((i) => S.fixtures[i]).filter((f) => f.s), S.eu.coef);
/** How far a club went in Europe: at 0 the league phase (rank: its place), 1 the round of 16, 2 the quarter-finals, 3
 * the semi-finals, 4 the final, 5 won; po: it played the knockout play-offs; out: it is out. null when not in. */
export function euRun(S, club) {
  const U = S.eu;
  if (!U || !U.clubs.includes(club)) return null;
  const rank = U.table ? U.table.indexOf(club) + 1 : null, po = (U.ties[0] ?? []).some((i) => S.ties[i].hi === club || S.ties[i].lo === club);
  if (U.winner === club) return { at: 5, rank, po, out: false };
  for (let k = U.ties.length - 1; k >= 1; k--) for (const i of U.ties[k] ?? []) { const T = S.ties[i]; if (T.hi === club || T.lo === club) return { at: k + (T.w === club ? 1 : 0), rank, po, out: Boolean(T.w && T.w !== club) }; }
  const T0 = (U.ties[0] ?? []).map((i) => S.ties[i]).find((T) => T.hi === club || T.lo === club);
  return { at: T0?.w === club ? 1 : 0, rank, po, out: Boolean(rank > 24 || (T0?.w && T0.w !== club)) };
}

// ---------- settling ties ----------
const flip = (x) => x && [x[1], x[0]];
const orient = (f, hi) => (f.h === hi ? { s: f.s, et: f.et, pen: f.pen } : { s: flip(f.s), et: flip(f.et), pen: flip(f.pen) });
/** Who goes through, once a tie's legs are in. A level tie gets its extra time and shootout from ctx (club strength for
 * the other clubs; the coach's own come from his match first, career.js). */
export function finishTie(S, T, ctx) {
  if (T.w) return true;
  const fx = T.fx.map((i) => S.fixtures[i]);
  if (fx.some((f) => !f.s)) return false;
  const last = fx.at(-1), res = () => F.tieWinner(T.hi, T.lo, fx.map((f) => orient(f, T.hi)), { et: T.et, pens: T.pens, away: T.away });
  let r = res();
  if (!r && T.et && !last.et) { last.et = ctx.extra(last.h, last.a, last); r = res(); }
  if (!r) { last.pen = ctx.pens(last.h, last.a); r = res(); }
  Object.assign(T, { w: r.w, how: r.how, agg: r.agg });
  return true;
}
/** The tie a coach's match decides, if it is the last leg and the tie stands level: 'et' when extra time is next,
 * 'pens' when penalties are, null otherwise. */
export function levelAfter(S, f) {
  if (f.tie == null) return null;
  const T = S.ties[f.tie], fx = T.fx.map((i) => S.fixtures[i]);
  if (fx.at(-1) !== f || fx.some((x) => !x.s)) return null;
  const r = F.tieWinner(T.hi, T.lo, fx.map((x) => orient(x, T.hi)), { et: T.et, pens: T.pens, away: T.away });
  return r ? null : T.et && !f.et ? 'et' : 'pens';
}

// ---------- playing on ----------
/** Plays every other match before the club's next one (or before `until`, in hours), settles the ties, makes the next
 * stages and draws, and stops at the club's next match. club null plays the whole season (or to `until`). */
export function settle(S, club, ctx, until = Infinity) {
  for (let g = 0; g < 50000; g++) {
    for (const T of S.ties) if (!T.w) finishTie(S, T, ctx);
    if (generate(S, ctx)) continue;
    const mine = club ? nextOf(S, club) : null, lim = Math.min(until, mine ? when(S, mine.f) : Infinity);
    let best = Infinity;
    for (const f of S.fixtures) if (!f.s && f.h !== club && f.a !== club) { const t = when(S, f); if (t < best) best = t; }
    if (!(best < lim)) return mine;
    for (const f of S.fixtures) if (!f.s && f.h !== club && f.a !== club && when(S, f) === best) f.s = ctx.score(f.h, f.a, f);
  }
  throw new Error('season did not settle');
}
/** Whether a stage, a knockout round, a cup round or a continental stage still to be made has a day before t (hours):
 * the club's next match may yet come before the one it knows (the play-offs, the second tournament, a draw). */
export function pending(S, t) {
  const before = (sl) => sl.flat(2).some((r) => when(S, { r }) < t);
  const made = new Set(S.fixtures.map((f) => (f.cc ? `${f.cc}:${f.k}` : f.cup != null ? `cup:${f.cup}` : `st:${f.st}`)));
  return S.stages.some((st, si) => (st.kind === 'ko' ? before(st.slots.slice(st.ties.length)) : !made.has(`st:${si}`) && before(st.slots)))
    || (S.cup?.rounds ?? []).some((r, k) => k >= (S.cup.at ?? 0) && !made.has(`cup:${k}`) && before(r.slots))
    || (S.cc ?? []).some((U) => U.stages.some((st, si) => !made.has(`${U.key}:${si}`) && before(st.slots)));
}
/** Whether the whole season is played: every stage, every tie, the cup. */
export const over = (S) => S.fixtures.every((f) => f.s) && S.stages.every((_, i) => stageDone(S, i)) && (!S.cup || S.cup.done) && (!S.eu || S.eu.done) && (S.cc ?? []).every((U) => U.done);
