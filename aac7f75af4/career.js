// Career mode: the coach takes a real club through its league, week by week and season after season. Plain data and
// numbers only (no DOM), so node can play whole seasons headless (careercheck.mjs). Formulas and their sources:
// ~/coach-sim-work/research/career-mode-2026-12.md section 4; "E" marks a number we chose rather than measured.
import { ASKS } from './asks.js';
import { HABITS, fromClub, labels, xiLevel } from './team.js';

export const SCHEMA = 1;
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
const xiIds = (D, t) => labels(D, t.formation).map((l) => t.slots[l]).filter(Boolean);
function newPlayer(id, day) {
  // a habit is three quarters known, an ask half (the same as a friendly), give or take .03 so no two start alike (E)
  const m0 = HABITS.map((on, k) => Math.round(((on ? 0.75 : 0.5) + (hash(`${id}:${k}`) - 0.5) * 0.06) * 1000) / 1000);
  return { d: 0, at: day * 24, sharp: 0.8, fit: 1, fam: [...m0], m0, used: m0.map(() => day), last: day, idle: 0, lm: 0, min: 0, apps: 0, goals: 0, sw: 0 };
}
/** A new career at a club: its pack squad, its usual eleven, a calendar for its league. It starts a week before the
 * first round, after pre-season (sharpness .8 from the friendlies, full fitness). */
export function newCareer(D, { league, club, slot = 1, seed = Math.floor(Math.random() * 2 ** 31) }) {
  const c = { v: SCHEMA, slot, seed, league, club, idx: 0, rng: seed >>> 0, template: 'balanced', focus: null, rest: [], team: fromClub(D, club), players: {}, inbox: [], seasons: [], live: null, settle: 0, phase: 'plan' };
  c.season = buildSeason(D, c, 0);
  c.day = c.season.rounds[0].day - 7;
  c.now = c.day * 24 + 10;
  for (const p of squadOf(D, c)) c.players[p.id] = newPlayer(p.id, c.day);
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
/** Five weekly plans (E). intensity scales every session's load; share is the part of the ball-rolling minutes spent on
 * principles (the rest is general play, finishing and set pieces); spread says which principles get it. Sized so a
 * principle drilled in a Tactical week, with match minutes on top, passes .8 in about 7 weeks from .5 (Bromilow:
 * 7.0 +/- 3.2 weeks to about 80%), and in about 10 in a Balanced one. */
export const TEMPLATES = {
  balanced: { name: 'Balanced', intensity: 1, share: 0.15, spread: 'focus', sharp: 1, fit: 0, say: 'The usual week: two hard days, some time on your focus.' },
  tactical: { name: 'Tactical', intensity: 0.9, share: 0.3, spread: 'focus', sharp: 1, fit: 0, say: 'Twice the time on your focus, a little less running.' },
  physical: { name: 'Physical', intensity: 1.2, share: 0.05, spread: 'focus', sharp: 2.5, fit: 0.004, say: 'Harder running: sharper and fitter, more tired on match day.' },
  recovery: { name: 'Recovery', intensity: 0.8, share: 0.1, spread: 'focus', sharp: 1, fit: 0, say: 'Lighter days so tired legs come back.' },
  prep: { name: 'Match prep', intensity: 0.9, share: 0.2, spread: 'plan', sharp: 1, fit: 0, say: 'Rehearse your plan: a little of every principle you use.' },
};
/** High-speed running per session as a share of a match's (Chena 2021, research 2.3); comp is the make-up session for
 * men who did not start (E). */
const LOAD = { comp: 0.35, tension: 0.276, duration: 0.497, speed: 0.156, activation: 0.289 };
export const SLOT_WORDS = { rec: 'recovery', off: 'day off', tension: 'small spaces, short bursts', duration: 'big spaces, long runs', speed: 'speed and the opponent', activation: 'activation and set pieces' };
/** The days between two matches g days apart: two hard days in a 7-day cycle, one in 6, none shorter (Buchheit). */
export function slotsFor(g) {
  if (g <= 1) return [];
  const end = { 2: [], 3: ['activation'], 4: ['speed', 'activation'], 5: ['off', 'speed', 'activation'], 6: ['off', 'duration', 'speed', 'activation'] }[g];
  if (end) return ['rec', ...end];
  const extra = Array.from({ length: g - 7 }, (_, i) => ['off', 'tension', 'duration'][i % 3]);
  return ['rec', 'off', ...extra, 'tension', 'duration', 'speed', 'activation'];
}
/** Ball-rolling minutes the coach can split in a gap (design/game/07-game-design.md:250). */
const pool = (g) => (g >= 7 ? Math.min(400, 200 + 30 * (g - 7)) : [0, 0, 0, 30, 70, 120, 170][g] ?? 0);
/** Minutes on each principle in each session that carries tactics. */
function perSession(D, c, T, g) {
  const n = slotsFor(g).filter((s) => s !== 'rec' && s !== 'off').length, f = focusOf(D, c);
  const w = T.spread === 'plan' ? weights(c.team) : PRINCIPLES.map((_, k) => (f.includes(k) ? 1 : 0)), sum = w.reduce((s, x) => s + x, 0);
  return PRINCIPLES.map((_, k) => (n && sum ? (T.share * pool(g) * w[k]) / sum / n : 0));
}
const learn = (ps, k, h) => { ps.fam[k] = 1 - (1 - ps.fam[k]) * Math.exp(-h / (2.1 * PRINCIPLES[k].k)); };
/** Fatigue as a debt that fades: half of it is gone in 31 hours, so a full match leaves 3% at 72 hours. */
function addLoad(ps, t, x) { ps.d = ps.d * Math.exp(-Math.max(0, t - ps.at) / 44.7) + x; ps.at = t; }
function dayStep(ps, day, slot, T, per, rested) {
  // MD+1: men who played 45 minutes or more recover; the others make up the load they did not get
  const kind = rested || !slot || slot === 'off' ? null : slot === 'rec' ? (ps.lm >= 45 ? null : 'comp') : slot;
  if (kind) {
    addLoad(ps, day * 24 + 10.5, 0.0525 * LOAD[kind] * T.intensity);
    ps.sharp = Math.min(1, ps.sharp + 0.004 * T.sharp);
    if (ps.fit < 1) ps.fit = Math.min(1, ps.fit + T.fit);
    if (kind !== 'comp') per.forEach((mins, k) => { if (mins > 0) { learn(ps, k, (mins / 60) * 0.6); ps.used[k] = day; } });
  }
  ps.idle = kind ? 0 : ps.idle + 1;
  if (day - ps.last >= 7) ps.sharp *= 0.85 ** (1 / 7); // a week with no match minutes costs 15% of sharpness
  if (ps.idle >= 7) ps.fit = Math.max(0, ps.fit - 0.0075 / 7); // a week with no training costs .75% of base fitness
  for (let k = 0; k < 6; k++) if (day - ps.used[k] > 14 && ps.fam[k] > ps.m0[k]) ps.fam[k] = ps.m0[k] + (ps.fam[k] - ps.m0[k]) * 0.93 ** (1 / 30);
  // stage 1 hook: the day's injury hazard from this load goes here (research 4.7)
}
function runDays(c, nf, T, per, rest, players = c.players) {
  const g = nf.day - c.day, slots = slotsFor(g);
  for (let i = 1; i <= g; i++) for (const [id, ps] of Object.entries(players)) dayStep(ps, c.day + i, i < g ? slots[i - 1] : null, T, per, rest.has(id));
  // a winter break ends with a camp and friendlies, as pre-season does (E)
  if (g >= CAMP) for (const ps of Object.values(players)) ps.sharp = Math.max(ps.sharp, 0.8);
}
const CAMP = 28;
/** What the coach's plan would do by kick-off: freshness per man and the eleven's familiarity, without doing it. */
export function forecast(D, c) {
  const nf = nextFixture(c), ko = nf ? nf.day * 24 + nf.hour : c.now;
  const players = c.phase === 'plan' && nf ? structuredClone(c.players) : c.players;
  if (players !== c.players) { const T = TEMPLATES[c.template] ?? TEMPLATES.balanced; runDays(c, nf, T, perSession(D, c, T, nf.day - c.day), new Set(c.rest.map(String)), players); }
  return { ko, fresh: Object.fromEntries(Object.entries(players).map(([id, ps]) => [id, freshAt(ps, ko)])), fam: teamFam(D, c, players), players };
}
/** The days to the next match: sessions, recovery, learning and forgetting for every man; then it is match day. */
export function train(D, c) {
  const nf = nextFixture(c);
  if (!nf || c.phase !== 'plan') return false;
  const T = TEMPLATES[c.template] ?? TEMPLATES.balanced, g = nf.day - c.day, per = perSession(D, c, T, g), rest = new Set(c.rest.map(String));
  const before = teamFam(D, c), sharp = sharpNow(c);
  runDays(c, nf, T, per, rest);
  c.day = nf.day;
  c.now = nf.day * 24 + nf.hour;
  const hard = slotsFor(g).filter((s) => s === 'tension' || s === 'duration').length, on = per.map((m, k) => [m * slotsFor(g).filter((s) => s !== 'rec' && s !== 'off').length, k]).filter(([m]) => m >= 1);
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
  return Object.fromEntries(Object.entries(c.players).map(([id, ps]) => [id, { phys: physOf(ps, t), mastery: ps.fam.map((m) => Math.round(m * 1000) / 1000), emax: emax() }]));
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
export function applyMatch(D, c, { score, minutes = {}, goals = {} }) {
  const nf = nextFixture(c);
  if (!nf || c.phase !== 'matchday' || nf.f.s) return false;
  const before = teamFam(D, c), sharp = sharpNow(c), t = nf.day * 24 + nf.hour + 2, live = weights(c.team).map((w) => w > 0);
  nf.f.s = score;
  for (const [id, ps] of Object.entries(c.players)) {
    const min = Math.round(minutes[id] || 0);
    ps.lm = min;
    ps.goals += goals[id] || 0;
    if (!min) continue;
    addLoad(ps, t, (0.15 * min) / 90);
    ps.sharp = Math.min(1, ps.sharp + (0.12 * min) / 90);
    Object.assign(ps, { last: nf.day, idle: 0, min: ps.min + min, apps: ps.apps + 1 });
    // a principle is live for about a tenth of a match (E); match minutes need no drill discount
    live.forEach((on, k) => { if (on) { learn(ps, k, (0.1 * min) / 60); ps.used[k] = nf.day; } });
  }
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
  const me = ownStrength(D, c), o = c.season.str[nf.opp];
  return applyMatch(D, c, { score: nf.home ? scoreOf(c, me, o) : scoreOf(c, o, me), minutes: Object.fromEntries(xiIds(D, c.team).map((id) => [id, 90])) });
}

// ---------- seasons ----------
function endSeason(D, c) {
  for (const f of c.season.fixtures) if (!f.s) f.s = scoreOf(c, c.season.str[f.h], c.season.str[f.a]);
  const tb = table(c), pos = tb.findIndex((r) => r.club === c.club) + 1, me = tb[pos - 1], sq = squadOf(D, c);
  const top = (key) => sq.map((p) => [p.name, c.players[p.id]?.[key] ?? 0]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  c.seasons.push({ label: c.season.label, league: c.league, pos, of: tb.length, p: me.p, w: me.w, d: me.d, l: me.l, gf: me.gf, ga: me.ga, pts: me.pts, champion: tb[0].club, scorers: top('goals'), minutes: top('min'), settle: c.settle });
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
  for (const ps of Object.values(c.players)) {
    for (let k = 0; k < 6; k++) if (ps.fam[k] > ps.m0[k]) ps.fam[k] = ps.m0[k] + (ps.fam[k] - ps.m0[k]) * 0.93 ** (28 / 30);
    Object.assign(ps, { d: 0, at: c.day * 24, sharp: 0.8, fit: Math.min(1, ps.fit - 0.045 + 0.1), used: ps.used.map(() => c.day), last: c.day, idle: 0, lm: 0, min: 0, apps: 0, goals: 0, sw: 0 });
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
/** A saved career, checked: a different schema or a club the pack no longer has opens nothing. */
export function load(D, raw) {
  if (!raw || raw.v !== SCHEMA || !D.club.has(raw.club)) return null;
  for (const p of squadOf(D, raw)) raw.players[p.id] ??= newPlayer(p.id, raw.day);
  return raw;
}
