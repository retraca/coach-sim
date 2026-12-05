// Teams: who fits which slot, the plans, and the engine's TeamSetup. No DOM.
// A team: { name, formation, slots: {label: playerId}, bench: [ids], plan: [answer per ask], key: [asks starred], cards, instr: {label: name | 'mark:K'}, board: {label: {phase: [dx, dy]}} }

import { N_ASKS, askOf } from './asks.js';
import { boardSetup } from './whiteboard.js';

export const FORMATIONS = ['4-3-3', '4-2-3-1', '4-4-2', '4-4-1-1', '4-1-4-1', '3-4-3', '3-5-2'];
const SIDE = { RB: 'RB', LB: 'RB', RWB: 'RWB', LWB: 'RWB', RW: 'RW', LW: 'RW', RM: 'RM', LM: 'RM' };
const PLAIN = { GK: 'GK', DM: 'DM', RDM: 'DM', LDM: 'DM', AM: 'AM', ST: 'ST', RCF: 'ST', LCF: 'ST', RCM: 'CM', LCM: 'CM', RCB: 'CB', LCB: 'CB', CB: 'CB' };
const MIRROR = { RB: 'LB', LB: 'RB', RM: 'LM', LM: 'RM', RW: 'LW', LW: 'RW' };
export const slotClass = (l) => SIDE[l] || PLAIN[l];
export const line = (l) => ({ GK: 0, RB: 1, RWB: 1, CB: 1, DM: 2, CM: 2, AM: 2, RM: 3, RW: 3, ST: 3 })[slotClass(l)];

/** How well a player's real positions suit a slot, 0 to 1. */
export function fit(D, label, p) {
  const cls = slotClass(label);
  const left = label[0] === 'L';
  let sum = 0;
  for (const [pos, share] of Object.entries(p.pos)) {
    if ((pos === 'GK') !== (cls === 'GK')) continue;
    let f = D.fit[cls][SIDE[label] && left ? MIRROR[pos] || pos : pos] ?? 0.1;
    if (cls === 'CB' && label !== 'CB' && pos === 'CB' && p.foot) f = (p.foot === 'left') === left ? 1 : 0.92;
    sum += share * f;
  }
  return sum;
}
/** A natural position counts in full, anything less falls off fast. */
export const suit = (f) => Math.min(1, f / 0.85) ** 2;
export const labels = (D, f) => D.formations[f].map((s) => s[0]);

// ---- how the team plays ----
// Everything a side does is an ask (asks.js). Underneath, every team plays the same average football:
// the engine's base style, measured against real leagues, with the asks on top.
const BASE_STYLE = { line_lo: 25.04, line_hi: 41.96, line_depth: 31.95, press_dist: 11, compact: 0.62, directness: 0.5, crossing: 0.5, shooting: 0.5, counter: 0.5 };
/** Find the free man, third-man runs and stepping up together are habits; the press, the hunt and the drop are asks. */
export const HABITS = [false, true, true, true, false, true];
export const PLANS = {
  'Own game': {},
  'Press high': { meet: 1, line: 1, lost: 1, jump: 1, touches: 1, exit: 1 },
  'Keep the ball': { goal_kicks: 1, exit: 1, touches: 1, lost: 1, won: 2, touchline: 1 },
  'Hit on the break': { meet: 3, line: 2, block: 1, lost: 3, won: 1, stay_up: 2 },
  'Down the sides': { exit: 2, touchline: 1, wide_ball: 1, box: 4, stay_back: 1 },
  'Go long': { goal_kicks: 2, exit: 3, lost: 2, box: 4, duel: 1 },
  'Low block': { meet: 5, line: 3, block: 1, lost: 3, won: 1, stay_up: 2, show: 1 },
  'Mid block': { meet: 3, line: 2, block: 1, show: 1, lost: 2, won: 3 },
};
/** The plan's asks as the engine takes them. */
export const planOf = (name) => { const p = Array(N_ASKS).fill(0); for (const [id, v] of Object.entries(PLANS[name] || {})) p[askOf(id).k] = v; return p; };
/** The plan a team's asks match, or ''. */
export const planName = (plan) => Object.keys(PLANS).find((n) => planOf(n).every((v, k) => v === (plan[k] || 0))) ?? '';
/** The three points every player remembers: the asks this coach cares about most. */
export const keyAsks = (plan, key) => [...key, 255, 255, 255].slice(0, 3);

// ---- individual instructions ----
export const INSTR = {
  Sweep: ['Off your line, sweep behind them', ['GK']], OnLine: ['Stay on your line', ['GK']],
  Follow: ['Go with the striker when he drops', ['CB']], HoldLine: ['Hold the line whatever he does', ['CB']],
  Overlap: ['Overlap', ['RB', 'RWB']], StayBack: ['Stay back', ['RB', 'RWB']], Invert: ['Step into midfield', ['RB', 'RWB']],
  GetInBox: ['Get in the box every attack', ['CM']], StayBehind: ['Stay behind the ball', ['CM']],
  HugLine: ['Stay on the touchline', ['RW', 'RM']], CutInside: ['Cut inside', ['RW', 'RM']], Track: ['Track their full back all the way', ['RW', 'RM']],
  RunInBehind: ['Run in behind', ['ST']], DropDeep: ['Drop deep', ['ST']], Screen: ['Screen the defense', ['DM']], OnTheirSix: ['Sit on their six', ['ST', 'AM', 'CM']],
};
export function instrFor(D, formation, label) {
  const role = D.formations[formation].find((s) => s[0] === label)[1];
  const cls = slotClass(label);
  // the engine gives duties by role: a 4-4-2 central pair plays the holding role
  return Object.entries(INSTR).filter(([k, v]) => v[1].includes(cls) || (k === 'Screen' && role === 'DM')).map(([k, v]) => [k, v[0]]);
}
export const instrEngine = (v) => (!v ? 'None' : v.startsWith('mark:') ? { ManMark: Number(v.slice(5)) } : v);

// ---- picking ----
/** Best whole placement of eleven players over the shape's slots: greedy, then pair swaps. */
export function place(D, formation, ids) {
  const L = labels(D, formation), P = ids.map((i) => D.byId.get(i));
  const pairs = [];
  L.forEach((l, k) => P.forEach((p, i) => pairs.push([fit(D, l, p), k, i])));
  pairs.sort((a, b) => b[0] - a[0]);
  const at = Array(L.length).fill(null), used = new Set();
  for (const [, k, i] of pairs) if (at[k] === null && !used.has(i) && used.size < P.length) { at[k] = i; used.add(i); }
  for (let better = true; better;) {
    better = false;
    for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
      const s = (k, i) => (i === null ? 0 : fit(D, L[k], P[i]));
      if (s(a, at[b]) + s(b, at[a]) > s(a, at[a]) + s(b, at[b]) + 1e-9) { [at[a], at[b]] = [at[b], at[a]]; better = true; }
    }
  }
  const slots = {};
  L.forEach((l, k) => { if (at[k] !== null) slots[l] = ids[at[k]]; });
  return slots;
}

/** Fill empty slots from a pool: the best level for the slot, less for a man out of position. */
export function fillSlots(D, team, pool) {
  const taken = new Set([...Object.values(team.slots), ...team.bench]);
  for (const l of labels(D, team.formation)) {
    if (team.slots[l]) continue;
    let best = null, bs = -1;
    for (const p of pool) {
      if (taken.has(p.id)) continue;
      const s = p.level * suit(fit(D, l, p));
      if (s > bs) { bs = s; best = p; }
    }
    if (best) { team.slots[l] = best.id; taken.add(best.id); }
  }
}

export const BENCH_JOBS = [['GK', 'Keeper'], ['RCB', 'Center back'], ['RB', 'Full back'], ['DM', 'Holding midfielder'], ['AM', 'Attacking midfielder'], ['RW', 'Winger'], ['ST', 'Striker']];
/** Seven on the bench, one for each job, from a pool. */
export function fillBench(D, team, pool) {
  const taken = new Set([...Object.values(team.slots), ...team.bench]);
  BENCH_JOBS.forEach(([l], k) => {
    if (team.bench[k]) return;
    let best = null, bs = -1;
    for (const p of pool) {
      if (taken.has(p.id)) continue;
      const f = l[0] === 'R' ? Math.max(fit(D, l, p), fit(D, `L${l.slice(1)}`, p)) : fit(D, l, p);
      const s = p.level * suit(f);
      if (s > bs) { bs = s; best = p; }
    }
    if (best) { team.bench[k] = best.id; taken.add(best.id); }
  });
}

export function fromClub(D, name) {
  const c = D.club.get(name);
  const t = emptyTeam(name, c.formation);
  labels(D, c.formation).forEach((l, k) => { t.slots[l] = c.xi[k]; });
  fillBench(D, t, c.squad);
  return t;
}
export function emptyTeam(name = 'My team', formation = '4-3-3') {
  return { name, formation, slots: {}, bench: [], plan: Array(N_ASKS).fill(0), key: [], cards: [], instr: {}, board: {} };
}
export const isFull = (D, t) => labels(D, t.formation).every((l) => D.byId.has(t.slots[l]));
/** The eleven's mean level; a career passes its own reading of a man's level now (after development). */
export function xiLevel(D, t, lv = (p) => p.level) {
  const ps = labels(D, t.formation).map((l) => D.byId.get(t.slots[l])).filter(Boolean);
  return ps.length ? ps.reduce((s, p) => s + lv(p), 0) / ps.length : 0;
}

/** A change of shape keeps the eleven and puts each man where he fits best. */
export function reshape(D, t, formation) {
  const ids = labels(D, t.formation).map((l) => t.slots[l]).filter(Boolean);
  const old = t.slots, oldInstr = t.instr, oldBoard = t.board || {};
  const roleWas = Object.fromEntries(D.formations[t.formation]), roleNow = Object.fromEntries(D.formations[formation]);
  t.formation = formation;
  t.slots = place(D, formation, ids);
  t.instr = {};
  t.board = {};
  for (const [l, id] of Object.entries(t.slots)) {
    const was = Object.keys(old).find((k) => old[k] === id);
    const v = oldInstr[was];
    if (v && (v.startsWith('mark:') ? l !== 'GK' : instrFor(D, formation, l).some(([k]) => k === v))) t.instr[l] = v;
    // the whiteboard: a man who keeps his role keeps what was drawn for him, as in a match (World::set_formation);
    // the others take the new shape's places
    if (oldBoard[was] && roleWas[was] === roleNow[l]) t.board[l] = oldBoard[was];
  }
}

// ---- the engine's setup ----
// The pack's ratings sit 0.05 under the engine's scale: big-five starting elevens average what an engine test side of
// quality 0.55 has, role by role and rating by rating (0.04-0.07 under quality 0.6, the side the engine's goals, shots
// and speeds were fitted on). Without the lift, a season of real clubs scored 2.2 a match (real 2.7). Keeper-only
// ratings sit on the engine's scale already (handling .62 v .65).
export const PACK_LIFT = 0.05;
/** phys below 1 (a tired, rusty or unfit man in a career) costs speed and stamina in full and every other
 * attribute a third as much (career-mode research 4.2). dev (career only, from the second season): what his
 * development and ageing did to each ability since the pack, a factor per ability (career.js devFor). */
function attrs(D, p, phys = 1, speed = 1, dev = null) {
  const a = {}, rest = 1 - (1 - phys) / 3;
  D.attrs.forEach((k, i) => {
    const x = dev ? Math.min(0.98, p.a[i] * dev[i]) : p.a[i], v = k.startsWith('gk_') ? x : Math.min(0.98, x + PACK_LIFT);
    a[k] = (phys === 1 ? v : v * (k === 'top_speed' || k === 'stamina' ? phys : rest)) * (k === 'top_speed' ? speed : 1);
  });
  a.height = p.height;
  return a;
}
/** Shirt numbers as the match shows them: a number taken twice in one side moves to the first free one. */
export function shirter() {
  const used = new Set();
  return (want) => {
    let n = want;
    if (!n || n > 99 || used.has(n)) for (n = 2; used.has(n); n++);
    used.add(n);
    return n;
  };
}
// how often he tries each thing against his role (sim::Tend, pack element 13); a man with no data plays at the role's rates.
// weight (element 14, kg): mass beyond his height counts in the air; unknown (0) weighs what his height says
const TEND = ['takeon', 'shot_in', 'shot_out', 'cross', 'through', 'long', 'header', 'aerial', 'foul', 'pk', 'fk'];
const tendOf = (p) => ({
  ...(p.tend ? { tend: Object.fromEntries(TEND.map((k, i) => [k, p.tend[i]])) } : {}),
  ...(p.weight ? { weight: p.weight } : {}),
  // strong foot (element 5): a wide forward on his weaker foot's side cuts inside onto the strong one
  ...(p.foot === 'right' ? { foot: 1 } : p.foot === 'left' ? { foot: -1 } : {}),
});
// time together (decision 8): 1 - exp(-minutes / 1500) at 76 minutes a 2025/26 start shared, for each pair of the
// eleven and bench that D.starts can tell; the engine plays the rest as a typical pair (`CHEM_MID`). chem (career
// only, stage 3c): the career's minutes together on top; a man signed from another club starts at none with the
// squad; a pair the lineups cannot tell starts as the typical pair (CHEM_MID .34, about 623 minutes) plus the career's
const pairsOf = (D, ids, chem = null) => {
  const men = ids.map((id) => D.byId.get(id)).filter(Boolean);
  const pairs = [];
  men.forEach((a, i) => men.slice(i + 1).forEach((b) => {
    const s = D.starts?.(a, b), m = chem ? chem[a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`] ?? 0 : 0;
    const mins = s != null ? s * 76 + m : !chem ? null : a.club !== b.club ? m : m > 0 ? 623 + m : null;
    if (mins != null) pairs.push([a.id, b.id, Math.round(1000 * (1 - Math.exp(-mins / 1500))) / 1000]);
  }));
  return pairs.length ? { pairs } : {};
};
export function toSetup(D, t, { ai = false, name = t.name } = {}) {
  const shirt = shirter();
  // t.cond (career only): each man's condition and what he knows of each principle, from career.js condMap
  const man = (p, role, instr, c = t.cond?.[p.id]) => ({ id: p.id, role, shirt: shirt(p.shirt), attrs: attrs(D, p, c?.phys ?? 1, c?.speed ?? 1, c?.dev),
    // a principle that is off is still half known, so switching it on in a match works, only less well
    mastery: c?.mastery ?? HABITS.map((on) => (on ? 0.75 : 0.5)), emax: c?.emax ?? 0.8, instr, name: p.name, ...tendOf(p) });
  return {
    name,
    players: D.formations[t.formation].map(([l, role]) => man(D.byId.get(t.slots[l]), role, instrEngine(t.instr[l]))),
    style: { name: planName(t.plan) || 'custom', ...BASE_STYLE, plan: t.plan, key: keyAsks(t.plan, t.key || []) },
    active: HABITS, formation: t.formation, ai_coach: ai, manual_subs: !ai,
    board: boardSetup(labels(D, t.formation), t.board),
    bench: t.bench.filter(Boolean).map((id) => { const p = D.byId.get(id); return man(p, p.role, 'None'); }),
    ...pairsOf(D, [...D.formations[t.formation].map(([l]) => t.slots[l]), ...t.bench.filter(Boolean)], t.chem ?? null),
  };
}
