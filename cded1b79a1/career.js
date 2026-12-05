// Career mode: the coach takes a real club through its league, week by week and season after season. Plain data and
// numbers only (no DOM), so node can play whole seasons headless (careercheck.mjs). Formulas and their sources:
// ~/coach-sim-work/research/career-mode-2026-12.md section 4; "E" marks a number we chose rather than measured.
import { ASKS } from './asks.js';
import { HABITS, fillBench, fillSlots, fit, fromClub, labels, suit, xiLevel } from './team.js';

export const SCHEMA = 2; // 2: injuries (stage 1); load() migrates a version 1 save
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
/** Start Saturdays and formats, from the 2026/27 (or calendar 2027) season articles (research 2.5). Where the real
 * format splits the table or the date has no source, the note says what we play instead. */
const REGULAR = 'Regular phase only: the split into championship and relegation groups is not in yet.';
export const LEAGUES = {
  'Premier League': { start: '2026-08-22' },
  'La Liga': { start: '2026-08-15', note: 'Start date assumed.' },
  'Serie A': { start: '2026-08-22' },
  Bundesliga: { start: '2026-08-29', breaks: [[1220, 109]] },
  'Ligue 1': { start: '2026-08-22' },
  'Pro League': { start: '2026-07-25', note: 'Start date assumed.' },
  'Primeira Liga': { start: '2026-08-08', note: 'Start date assumed.' },
  'Brasileirão': { start: '2027-01-30' },
  Eredivisie: { start: '2026-08-08', note: 'Start date assumed.' },
  'Liga Profesional': { start: '2027-01-23', legs: 1, note: 'Regular phase only: one table of 30, everyone plays everyone once; the Apertura and Clausura groups and play-offs are not in yet.' },
  MLS: { start: '2027-02-20', legs: 1, note: 'Regular phase only: one table of 30, everyone plays everyone once; conferences and play-offs are not in yet.' },
  'Liga MX': { start: '2026-07-18', note: 'Regular phase only: Apertura and Clausura as one table, no play-offs.' },
  'J1 League': { start: '2026-08-08', note: 'Assumed double round robin and start date.' },
  HNL: { start: '2026-08-01', legs: 4, breaks: [[1221, 122]] },
  Ekstraklasa: { start: '2026-07-25', breaks: [[1220, 130]] },
  Superliga: { start: '2026-07-25', breaks: [[1207, 212]], note: REGULAR },
  Allsvenskan: { start: '2027-04-03' },
  'Süper Lig': { start: '2026-08-15' },
  'Russian Premier League': { start: '2026-07-25', breaks: [[1207, 226]] },
  'Austrian Bundesliga': { start: '2026-08-01', breaks: [[1213, 205]], note: REGULAR },
  'Swiss Super League': { start: '2026-07-25', legs: 3, breaks: [[1220, 116]], note: 'Regular phase only: 33 rounds; the split into two groups of six is not in yet.' },
  Eliteserien: { start: '2027-03-13' },
  'Czech First League': { start: '2026-07-25', breaks: [[1220, 129]], note: REGULAR },
  'Saudi Pro League': { start: '2026-08-15' },
  'Super League Greece': { start: '2026-08-22', breaks: [[1221, 103]], note: 'Regular phase only: the play-offs and play-outs are not in yet.' },
  'Scottish Premiership': { start: '2026-08-01', legs: 3, note: 'Regular phase only: 33 rounds; the split into two groups of six is not in yet.' },
};
/** International windows (month-day, E from the 2026/27 pattern): no league round on these Saturdays. Winter breaks
 * above are E too, except the Bundesliga, Russian, Swiss and Greek ones (research 2.5). */
const WINDOWS = [[901, 908], [1006, 1013], [1110, 1117], [321, 328], [601, 612]];
/** Circle method: club 0 stays, the rest turn one place a round. Venues alternate round to round; leg 2 mirrors leg 1. */
function roundRobin(clubs, legs) {
  const a = clubs.length % 2 ? [...clubs, null] : [...clubs], n = a.length, one = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      let x = a[i], y = a[n - 1 - i];
      if (i === 0 ? r % 2 : i % 2) [x, y] = [y, x];
      if (x && y) pairs.push([x, y]);
    }
    one.push(pairs);
    a.splice(1, 0, a.pop());
  }
  const out = [];
  for (let l = 0; l < legs; l++) for (const pairs of one) out.push(pairs.map(([x, y]) => (l % 2 ? [y, x] : [x, y])));
  return out;
}
/** Saturdays at 15:00 from the start, skipping international windows and winter breaks, with a few midweek rounds
 * (20:00) as the Premier League has (5 of 38), so some weeks give 3 days to recover instead of 7. */
function schedule(y, m, d, R, breaks) {
  let sat = dayOf(y, m, d);
  const blocked = (day) => { const p = parts(day), md = p.m * 100 + p.d; return [...WINDOWS, ...breaks].some(([a, b]) => (a <= b ? md >= a && md <= b : md >= a || md <= b)); };
  // later seasons open on the nearest Saturday, before a window rather than after it: weekdays drift a day a year,
  // and always moving on had a Bundesliga season open two weeks late
  sat += ((6 - parts(sat).w + 3) % 7) - 3;
  while (blocked(sat)) sat -= 7;
  const M = Math.round((R * 5) / 38), mid = new Map();
  for (let i = 0; i < M; i++) mid.set(Math.round(R * (0.3 + (0.6 * (i + 0.5)) / M)), i);
  const out = [];
  for (let r = 0; r < R; r++) {
    if (mid.has(r) && r > 0 && out[r - 1].hour === 15) {
      // only between two league Saturdays, never just before an international window or a break
      if (!blocked(sat)) { out.push({ day: out[r - 1].day + (mid.get(r) % 2 ? 4 : 3), hour: 20 }); continue; }
      mid.set(r + 1, mid.get(r));
    }
    while (blocked(sat)) sat += 7;
    out.push({ day: sat, hour: 15 });
    sat += 7;
  }
  return out;
}
/** Why the coach's club has 10 days or more without a league match (null for a normal gap); a two-week gap with no
 * word looked like a missing match in the 5 Dec QA. */
export function breakOf(c, from, to) {
  if (to - from < 10) return null;
  const hit = (list) => { for (let d = from + 1; d < to; d++) { const p = parts(d), md = p.m * 100 + p.d; if (list.some(([a, b]) => (a <= b ? md >= a && md <= b : md >= a || md <= b))) return true; } return false; };
  return hit(LEAGUES[c.league]?.breaks ?? []) ? 'winter break' : hit(WINDOWS) ? 'international break' : 'a round off';
}
/** Club strength for the other matches: the usual eleven's mean level against the league's, in units of the spread of
 * its players' levels (so a league's expected goals stay near the engine's 2.8 a match). */
function strengths(D, league) {
  const clubs = D.clubs.filter((x) => x.league === league), lv = clubs.map((x) => x.xi.map((id) => D.byId.get(id)?.level ?? 0));
  const all = lv.flat(), mu = mean(all), sd = Math.sqrt(mean(all.map((x) => (x - mu) ** 2))) || 1;
  return { str: Object.fromEntries(clubs.map((x, i) => [x.name, (mean(lv[i]) - mu) / sd])), lv: [mu, sd] };
}
function buildSeason(D, c, idx) {
  const meta = LEAGUES[c.league] ?? {}, [y, m, d] = (meta.start ?? '2026-08-15').split('-').map(Number);
  const rnd = mulberry(c.seed + idx * 7919), clubs = D.clubs.filter((x) => x.league === c.league).map((x) => x.name).sort();
  for (let i = clubs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [clubs[i], clubs[j]] = [clubs[j], clubs[i]]; }
  const rounds = roundRobin(clubs, meta.legs ?? 2);
  return {
    idx, label: m >= 6 ? `${y + idx}/${String((y + idx + 1) % 100).padStart(2, '0')}` : String(y + idx), note: meta.note ?? '',
    clubs: [...clubs].sort(), rounds: schedule(y + idx, m, d, rounds.length, meta.breaks ?? []),
    fixtures: rounds.flatMap((pairs, r) => pairs.map(([h, a]) => ({ r, h, a, s: null }))), ...strengths(D, c.league),
  };
}

// ---------- the career ----------
export const squadOf = (D, c) => D.club.get(c.club)?.squad ?? [];
export const ageOf = (c, p) => (p.age == null ? null : p.age + c.idx);
export const xiIds = (D, t) => labels(D, t.formation).map((l) => t.slots[l]).filter(Boolean);
function newPlayer(D, id, day) {
  // a habit is three quarters known, an ask half (the same as a friendly), give or take .03 so no two start alike (E)
  const m0 = HABITS.map((on, k) => Math.round(((on ? 0.75 : 0.5) + (hash(`${id}:${k}`) - 0.5) * 0.06) * 1000) / 1000);
  return { d: 0, at: day * 24, sharp: 0.8, fit: 1, fam: [...m0], m0, used: m0.map(() => day), last: day, idle: 0, lm: 0, min: 0, apps: 0, goals: 0, sw: 0, ...bodyOf(D, id, day) };
}
/** Stage 1 fields: keeper or not, the 7- and 28-day loads after pre-season, no injury, no history. */
function bodyOf(D, id, day) { const gk = who(D, id)?.role === 'GK'; return { gk, a: CHRONIC0 * (gk ? GK_LOAD : 1), ch: CHRONIC0 * (gk ? GK_LOAD : 1), pend: 0, ew: day, hd: [], inj: null, hist: [], slow: [] }; }
/** A new career at a club: its pack squad, its usual eleven, a calendar for its league. It starts a week before the
 * first round, after pre-season (sharpness .8 from the friendlies, full fitness). */
export function newCareer(D, { league, club, slot = 1, seed = Math.floor(Math.random() * 2 ** 31) }) {
  const c = { v: SCHEMA, slot, seed, league, club, idx: 0, rng: seed >>> 0, template: 'balanced', focus: null, rest: [], team: fromClub(D, club), players: {}, inbox: [], seasons: [], live: null, settle: 0, phase: 'plan' };
  c.season = buildSeason(D, c, 0);
  c.day = c.season.rounds[0].day - 7;
  c.now = c.day * 24 + 10;
  for (const p of squadOf(D, c)) c.players[p.id] = newPlayer(D, p.id, c.day);
  c.settle = planFam(D, c);
  const n = c.season.fixtures.filter((f) => f.h === club || f.a === club).length;
  event(c, `You take charge of ${club}.`, `${c.season.label}: ${n} league matches in the ${D.lgname(league).replace(/ \(.*\)$/, '')}, the first on ${dateText(c.season.rounds[0].day)}.${c.season.note ? ` ${c.season.note}` : ''}`);
  return c;
}
function event(c, text, why = '') { c.inbox.unshift({ day: c.day, text, why }); if (c.inbox.length > 80) c.inbox.length = 80; }

/** The coach's next league match, or null when the season is over. */
export function nextFixture(c) {
  const fs = c.season.fixtures;
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i];
    if (f.s || (f.h !== c.club && f.a !== c.club)) continue;
    const R = c.season.rounds[f.r];
    return { i, f, r: f.r, day: R.day, hour: R.hour, home: f.h === c.club, opp: f.h === c.club ? f.a : f.h, of: c.season.rounds.length };
  }
  return null;
}
export function table(c) {
  const rows = new Map(c.season.clubs.map((club) => [club, { club, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] }]));
  for (const f of c.season.fixtures) {
    if (!f.s) continue;
    const [x, y] = f.s, H = rows.get(f.h), A = rows.get(f.a);
    H.gf += x; H.ga += y; A.gf += y; A.ga += x;
    for (const [row, o] of [[H, Math.sign(x - y)], [A, Math.sign(y - x)]]) {
      row.p++;
      row[o > 0 ? 'w' : o ? 'l' : 'd']++;
      row.pts += o > 0 ? 3 : o ? 0 : 1;
      row.form.push(o > 0 ? 'W' : o ? 'L' : 'D');
    }
  }
  return [...rows.values()].map((r) => ({ ...r, form: r.form.slice(-5) }))
    .sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.club.localeCompare(b.club));
}
export const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`;

// ---------- what the coach sees (research section 5: coarse, but what the model uses) ----------
export const freshAt = (ps, t) => 1 - ps.d * Math.exp(-Math.max(0, t - ps.at) / 44.7);
export const physOf = (ps, t) => freshAt(ps, t) * (1 - 0.03 * (1 - ps.sharp)) * (0.94 + 0.06 * ps.fit);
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
    const day = c.day + i;
    for (const [id, ps] of Object.entries(players)) {
      if (ps.inj && day >= ps.inj.until) heal(D, c, id, ps, day);
      const kind = dayStep(ps, day, i < g ? slots[i - 1] : null, T, per, rest.has(id));
      if (D && kind) trainingRoll(D, c, id, ps, day, kind, T);
    }
  }
  // a winter break ends with a camp and friendlies, as pre-season does (E)
  if (g >= CAMP) for (const ps of Object.values(players)) if (!ps.inj) ps.sharp = Math.max(ps.sharp, 0.8);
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
/** The season the game does not play: a real club's squad also plays cup ties, Europe, friendlies and internationals
 * (ECIS clubs about 55 matches to our 38) and a pre-season of double sessions. The ECIS rates on our league-only
 * calendar give about 30 injuries a squad, not the measured 50 (P), so every hazard carries this factor (E). */
const UNSEEN = 1.65;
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
function gauss(c) { return Math.sqrt(-2 * Math.log(1 - rand(c))) * Math.cos(2 * Math.PI * rand(c)); }
/** Which injury, and how long out. The dice: one for the kind, then the lay-off, then (hamstring) whether he keeps a
 * small loss of top speed after (half do, E). */
function draw(c, ps, rates, day, set) {
  const sum = rates.reduce((s, [, r]) => s + r, 0);
  let u = rand(c) * sum, k = rates.at(-1)[0];
  for (const [kk, r] of rates) { if (u < r) { k = kk; break; } u -= r; }
  const K = KINDS[k], recur = k === 'hamstring' && (since(ps, 'hamstring', day) ?? 99) <= 60;
  const days = K.days ? Math.round(K.days[0] + (K.days[1] - K.days[0]) * rand(c)) : Math.max(1, Math.round(K.med * LAYOFF * (set === 'ma' ? MATCH_SEV : 1) * Math.exp(K.sd * gauss(c)) * (recur ? RECUR : 1)));
  return { k, days, recur, slow: k === 'hamstring' && rand(c) < 0.5 };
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
    `${cap(where)}. ${causes.length ? `What raised his risk: ${causes.join('; ')}.` : 'Nothing raised his risk: bad luck.'}`);
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** Back from injury: he trains again. Match sharpness he must win back; a hamstring can leave half a yard (E), an ACL
 * two seasons a little slower, for good past 25 (E, sized to the LaLiga ACL study). */
function heal(D, c, id, ps, day) {
  const inj = ps.inj, K = KINDS[inj.k];
  ps.inj = null;
  if (inj.slow) ps.slow.push({ f: 0.99, n: 10 });
  if (inj.k === 'acl') ps.slow.push(D && (ageNow(D, c, id) ?? 0) > 25 ? { f: 0.98 } : { f: 0.98, s: c.idx + 2 });
  if (!D) return;
  const p = who(D, id);
  event(c, `${p.name} is back in training after ${day - inj.day} days out (${K.name}).`,
    `${cap(SHARP[sharpIdx(ps.sharp)])}: games bring that back.${inj.slow ? ' He is a touch short of his top speed for about ten matches.' : ''}${inj.k === 'acl' ? ` He may never be quite as quick again${(ageNow(D, c, id) ?? 0) > 25 ? '' : ', though at his age it should come back in two seasons'}.` : ''} The first weeks back carry a load spike: his body has lost what it was used to.`);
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
function benchFor(D, setup, k, label, used) {
  const gk = setup.players[k].role === 'GK';
  let best = -1, bs = -Infinity;
  setup.bench.forEach((p, b) => {
    if (used.has(b) || (p.role === 'GK') !== gk) return;
    const s = (who(D, p.id)?.level ?? 0) * (label ? suit(fit(D, label, who(D, p.id))) : 1);
    if (s > bs) { bs = s; best = b; }
  });
  return best;
}
/** Turns the injuries rolled before kick-off into the engine's substitutions, against the match as last played: a man
 * already off or sent off before his minute is spared; otherwise the best unused bench man comes on at the next dead
 * ball, or he plays on when no change is left. `happened` is what applyMatch counts; `notes` go in the match feed. */
export function injuryPlan(D, inj, setup, meta, mine, formation) {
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
    const b = n + orders.length < 5 ? benchFor(D, setup, x.slot, L[x.slot], used) : -1;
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
/** The men in the coach's matchday squad who cannot play: [{id, at}] with at a place label or 'bench'. */
export function unfit(D, c, t = c.team, players = c.players) {
  const out = [];
  for (const l of labels(D, t.formation)) if (players[t.slots[l]]?.inj) out.push({ id: t.slots[l], at: l });
  for (const id of t.bench) if (id && players[id]?.inj) out.push({ id, at: 'bench' });
  return out;
}
/** Fill each injured man's place with the best fit man (a bench man may step up), then the bench from the rest.
 * Returns what changed, [{out, in, at}], for the coach to read: nothing is ever swapped without a word. */
export function fillGaps(D, c, t = c.team, players = c.players) {
  const gone = unfit(D, c, t, players);
  if (!gone.length) return [];
  const fitMen = squadOf(D, c).filter((p) => players[p.id] && !players[p.id].inj), bench = t.bench.map((id) => (id && !players[id]?.inj ? id : null)), swaps = [];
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
export const swapText = (D, swaps) => swaps.map((s) => (s.up ? `${s.in ? surname(who(D, s.in).name) : 'nobody'} onto the bench` : `${s.in ? surname(who(D, s.in).name) : 'nobody'} for ${surname(who(D, s.out).name)}${s.at === 'bench' ? ' on the bench' : ` (${s.at})`}`)).join(', ');
/** His top speed after an injury (1 when nothing lingers). */
export const speedOf = (ps) => (ps.slow ?? []).reduce((s, x) => s * x.f, 1);
export const injuryName = (k) => KINDS[k]?.name ?? k;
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
  const nf = nextFixture(c);
  if (!nf || c.phase !== 'plan') return false;
  const T = TEMPLATES[c.template] ?? TEMPLATES.balanced, g = nf.day - c.day, per = perSession(D, c, T, g), rest = new Set(c.rest.map(String));
  const before = teamFam(D, c), sharp = sharpNow(c);
  runDays(c, nf, T, per, rest, c.players, D);
  c.day = nf.day;
  c.now = nf.day * 24 + nf.hour;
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
  for (const lvl of [1, 2, 3]) {
    const ids = worse.filter(([, b]) => b === lvl).map(([id]) => id), all = ids.length > 3 && ids.length === Object.keys(c.players).length;
    if (ids.length) event(c, `${all ? 'The whole squad' : names(D, ids)} ${SHARP_VERB[lvl][ids.length > 1 && !all ? 1 : 0]}.`,
      'No match minutes for a week or more: sharpness drops about 15% a week. Match minutes bring it back; training alone only slows the drop.');
  }
  const up = better.filter(([, b]) => b === 0).map(([id]) => id);
  if (up.length) event(c, `${names(D, up)} ${up.length > 1 ? 'are' : 'is'} sharp again.`, 'Match minutes brought their sharpness back.');
}

// ---------- the match ----------
const emax = () => Math.min(0.9, Math.max(0.7, 0.8 /* + 0.02 x chemistry (stage 3) + 0.01 x confidence (stage 2) */));
/** What toSetup reads for the coach's men (team.cond): condition at kick-off and what they know of each principle. */
export function condMap(D, c) {
  const nf = nextFixture(c), t = nf ? nf.day * 24 + nf.hour : c.now;
  return Object.fromEntries(Object.entries(c.players).map(([id, ps]) => [id, { phys: physOf(ps, t), speed: speedOf(ps), mastery: ps.fam.map((m) => Math.round(m * 1000) / 1000), emax: emax() }]));
}
/** The opponent gets a fair standard: their men played the round before and had a Balanced week since, fully sharp
 * and fit, and know the default amount of each principle. */
export function oppCond(D, c, team) {
  const nf = nextFixture(c);
  if (!nf) return {};
  const prev = nf.r > 0 ? c.season.rounds[nf.r - 1] : null, from = prev ? prev.day : nf.day - 7;
  const ps = { d: 0, at: from * 24, sharp: 1, fit: 1, fam: [0, 0, 0, 0, 0, 0], m0: [0, 0, 0, 0, 0, 0], used: Array(6).fill(nf.day), last: from, idle: 0, lm: prev ? 90 : 0 };
  if (prev) addLoad(ps, prev.day * 24 + prev.hour + 2, 0.15);
  const g = nf.day - from, slots = slotsFor(g);
  for (let i = 1; i < g; i++) dayStep(ps, from + i, slots[i - 1], TEMPLATES.balanced, [0, 0, 0, 0, 0, 0], false);
  const phys = freshAt(ps, nf.day * 24 + nf.hour);
  return Object.fromEntries([...Object.values(team.slots), ...team.bench].filter(Boolean).map((id) => [id, { phys }]));
}
/** Minutes and goals for one side of an engine match. A substitution (bench man e[6] - 100) or a red card
 * (meta.sent_off) ends a man's time; minutes are scaled so the whole match is 90. */
export function minutesFrom(meta, setup, mine) {
  const sub = meta.kinds.indexOf('substitution'), goal = meta.kinds.indexOf('goal'), end = meta.ticks, minutes = {}, goals = {};
  for (let k = 0; k < 11; k++) {
    const i = mine * 11 + k, stints = [];
    let man = setup.players[k], from = 0;
    for (const e of meta.events) if (e[1] === sub && e[2] === i && e[6] >= 100 && setup.bench[e[6] - 100]) { stints.push([man, from, e[0]]); man = setup.bench[e[6] - 100]; from = e[0]; }
    stints.push([man, from, end]);
    const red = meta.sent_off.find(([, a]) => a === i);
    if (red) for (const s of stints) s[2] = Math.max(s[1], Math.min(s[2], red[0]));
    for (const [p, a, b] of stints) minutes[p.id] = (minutes[p.id] || 0) + ((b - a) * 90) / end;
    for (const e of meta.events) {
      if (e[1] !== goal || e[2] !== i) continue;
      const s = stints.find(([, a, b]) => e[0] >= a && e[0] <= b);
      if (s) goals[s[0].id] = (goals[s[0].id] || 0) + 1;
    }
  }
  for (const id of Object.keys(minutes)) minutes[id] = Math.round(minutes[id]);
  return { minutes, goals };
}
/** Poisson goals from club strength, with a home edge of about .28 goals (research 4.3). */
function poisson(c, lam) { const L = Math.exp(-lam); let k = 0, p = rand(c); while (p > L) { k++; p *= rand(c); } return k; }
function scoreOf(c, sh, sa) { return [poisson(c, 1.4 * Math.exp(0.25 * (sh - sa) + 0.1)), poisson(c, 1.4 * Math.exp(0.25 * (sa - sh) - 0.1))]; }
const ownStrength = (D, c) => (xiLevel(D, c.team) - c.season.lv[0]) / c.season.lv[1];
/** After the coach's match: minutes, freshness, sharpness and familiarity for each man, the rest of the round from
 * club strength, the table, and what changed in words. Applying the same match twice does nothing. */
/** injured: the eleven's injuries rolled before kick-off that happened (injuryPlan); rolled: the men whose time those
 * dice covered. Everyone else who played gets his dice after the match on his minutes. */
export function applyMatch(D, c, { score, minutes = {}, goals = {}, injured = [], rolled = [] }) {
  const nf = nextFixture(c);
  if (!nf || c.phase !== 'matchday' || nf.f.s) return false;
  const before = teamFam(D, c), sharp = sharpNow(c), t = nf.day * 24 + nf.hour + 2, live = weights(c.team).map((w) => w > 0);
  nf.f.s = score;
  for (const [id, ps] of Object.entries(c.players)) {
    const min = Math.round(minutes[id] || 0);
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
    // a principle is live for about a tenth of a match (E); match minutes need no drill discount
    live.forEach((on, k) => { if (on) { learn(ps, k, (0.1 * min) / 60); ps.used[k] = nf.day; } });
  }
  for (const x of injured) {
    const ps = c.players[x.id];
    if (ps && !ps.inj) injure(D, c, x.id, ps, nf.day, x, `${x.off === false ? `hurt in the ${ordinal(x.min)} minute and played on, no changes left,` : `went off in the ${ordinal(x.min)} minute`} ${nf.home ? 'at home to' : 'away at'} ${nf.opp}`, x.causes ?? []);
  }
  postMatchRolls(D, c, nf, minutes, new Set(rolled.map(Number)));
  for (const f of c.season.fixtures) if (f.r === nf.r && !f.s) f.s = scoreOf(c, c.season.str[f.h], c.season.str[f.a]);
  c.settle += 0.22 * (planFam(D, c) - c.settle);
  c.now = t;
  c.live = null;
  const [x, y] = nf.home ? score : [score[1], score[0]], tb = table(c), pos = tb.findIndex((r) => r.club === c.club) + 1, me = tb[pos - 1];
  const scorers = Object.entries(goals).filter(([id]) => c.players[id]).map(([id, n]) => `${surname(who(D, id).name)}${n > 1 ? ` ${n}` : ''}`);
  event(c, `${x > y ? 'Won' : x < y ? 'Lost' : 'Drew'} ${x}-${y} ${nf.home ? 'at home to' : 'away at'} ${nf.opp}.`,
    `${scorers.length ? `Scorers: ${scorers.join(', ')}. ` : ''}${ordinal(pos)} of ${tb.length} with ${me.pts} point${me.pts === 1 ? '' : 's'} from ${me.p} match${me.p === 1 ? '' : 'es'}.`);
  gradeEvents(D, c, before, () => 'Match minutes teach it too: a principle is live for about a tenth of a match.');
  sharpEvents(D, c, sharp);
  const next = nextFixture(c);
  if (!next) return endSeason(D, c), true;
  c.phase = 'plan';
  const g = next.day - nf.day, played = Object.entries(minutes).filter(([id, m]) => m >= 60 && c.players[id]).map(([id]) => id);
  if (g <= 4 && played.length) event(c, `Short turnaround: ${g} days to ${weekday(next.day)}'s match against ${next.opp}.`, `${played.length} men played an hour or more and are at ${freshShown(freshAt(c.players[played[0]], c.now)).pct} now. A full match still leaves about 3% three days later: rest some from training, or rotate.`);
  return true;
}
/** The coach's own match from club strength, with the eleven on the sheet playing 90 minutes (fast-forward and checks). */
export function simMatch(D, c) {
  if (c.phase === 'plan') train(D, c);
  const nf = nextFixture(c);
  if (!nf || c.phase !== 'matchday') return false;
  // the assistant fills in for the injured on this match's sheet only, and says so; the coach's own sheet stays
  const t = structuredClone(c.team), swaps = fillGaps(D, c, t);
  if (swaps.length) event(c, `Your assistant filled in for the injured: ${swapText(D, swaps)}.`, 'For this match only: your own team sheet is as you left it.');
  const me = ownStrength(D, c), o = c.season.str[nf.opp], xi = xiIds(D, t), minutes = Object.fromEntries(xi.map((id) => [id, 90]));
  const inj = matchInjuries(D, c, xi), setup = { players: xi.map((id) => ({ id, role: who(D, id).role === 'GK' ? 'GK' : 'X' })), bench: t.bench.filter(Boolean).map((id) => ({ id, role: who(D, id).role === 'GK' ? 'GK' : 'X' })) }, used = new Set(), L = labels(D, t.formation);
  // as the engine would: the best unused bench man comes on at the injured man's minute, five changes at most
  for (const x of [...inj].sort((a, b) => a.min - b.min)) {
    minutes[x.id] = x.min;
    const b = used.size < 5 ? benchFor(D, setup, x.slot, L[x.slot], used) : -1;
    if (b >= 0) { used.add(b); minutes[setup.bench[b].id] = 90 - x.min; } else minutes[x.id] = 90;
    x.off = b >= 0;
  }
  return applyMatch(D, c, { score: nf.home ? scoreOf(c, me, o) : scoreOf(c, o, me), minutes, injured: inj, rolled: xi });
}

// ---------- seasons ----------
function endSeason(D, c) {
  for (const f of c.season.fixtures) if (!f.s) f.s = scoreOf(c, c.season.str[f.h], c.season.str[f.a]);
  const tb = table(c), pos = tb.findIndex((r) => r.club === c.club) + 1, me = tb[pos - 1], sq = squadOf(D, c);
  const top = (key) => sq.map((p) => [p.name, c.players[p.id]?.[key] ?? 0]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  c.seasons.push({ label: c.season.label, league: c.league, pos, of: tb.length, p: me.p, w: me.w, d: me.d, l: me.l, gf: me.gf, ga: me.ga, pts: me.pts, champion: tb[0].club, scorers: top('goals'), minutes: top('min'), settle: c.settle, injuries: c.injuries ?? 0 });
  c.phase = 'season-end';
  event(c, `Season over: ${ordinal(pos)} of ${tb.length} with ${me.pts} points.`, `${tb[0].club === c.club ? 'Champions!' : `Champions: ${tb[0].club}.`} Your record: won ${me.w}, drew ${me.d}, lost ${me.l}, goals ${me.gf}-${me.ga}.`);
}
/** Next season: the same league, a new calendar a year on, every man a year older. Six weeks off cost what was learned
 * (two weeks of grace, then the monthly fade); pre-season brings fitness back and sharpness to .8. */
export function nextSeason(D, c) {
  if (c.phase !== 'season-end') return false;
  c.idx++;
  c.season = buildSeason(D, c, c.idx);
  c.day = c.season.rounds[0].day - 7;
  c.now = c.day * 24 + 10;
  c.injuries = 0;
  for (const [id, ps] of Object.entries(c.players)) {
    for (let k = 0; k < 6; k++) if (ps.fam[k] > ps.m0[k]) ps.fam[k] = ps.m0[k] + (ps.fam[k] - ps.m0[k]) * 0.93 ** (28 / 30);
    // over the summer the injured heal or stay out; an ACL's young-man slowness ends after two seasons
    if (ps.inj && ps.inj.until <= c.day) heal(D, c, id, ps, c.day);
    ps.slow = ps.slow.filter((s) => s.s == null || s.s > c.idx);
    const L0 = ps.inj ? 0.05 : CHRONIC0 * (ps.gk ? GK_LOAD : 1);
    Object.assign(ps, { d: 0, at: c.day * 24, sharp: ps.inj ? ps.sharp : 0.8, fit: Math.min(1, ps.fit - 0.045 + 0.1), used: ps.used.map(() => c.day), last: c.day, idle: 0, lm: 0, min: 0, apps: 0, goals: 0, sw: 0, a: L0, ch: L0, pend: 0, ew: c.day, hd: [] });
  }
  Object.assign(c, { phase: 'plan', live: null, rest: [] });
  event(c, `Season ${c.season.label} starts.`, `First match ${dateText(c.season.rounds[0].day)}. Your players are a year older. Six weeks off cost a little of what they knew of your game.`);
  return true;
}

/** Fast-forward n of the coach's matches from club strength (the page's debug hook: window.game.career.sim). */
export function simWeeks(D, c, n = 1) {
  let k = 0;
  while (k < n && c.phase !== 'season-end' && simMatch(D, c)) k++;
  return k;
}
/** Saves this version can open: its own, and version 1 (stage 0), which it brings up to date. */
export const canLoad = (raw) => Boolean(raw && (raw.v === SCHEMA || raw.v === 1) && raw.season);
/** A saved career, checked: an unknown schema or a club the pack no longer has opens nothing. A version 1 save gets
 * the stage 1 fields: no injuries, no history, the loads of a man in his usual week. */
export function load(D, raw) {
  if (!canLoad(raw) || !D.club.has(raw.club)) return null;
  if (raw.v === 1) {
    for (const [id, ps] of Object.entries(raw.players)) Object.assign(ps, bodyOf(D, id, raw.day));
    Object.assign(raw, { v: SCHEMA, injuries: 0 });
    if (raw.live) raw.live.inj = [];
  }
  for (const p of squadOf(D, raw)) raw.players[p.id] ??= newPlayer(D, p.id, raw.day);
  return raw;
}
