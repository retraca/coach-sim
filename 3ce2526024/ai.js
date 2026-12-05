// The AI coach. It drafts an eleven at a chosen strength, reads your team, prepares game plans, tries
// them against you on the real engine, and changes things during the match. No DOM.
import { ASKS, askOf } from './asks.js';
import { PLANS, emptyTeam, fillBench, fit, labels, planOf, planName, slotClass, toSetup, xiLevel } from './team.js';

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const LEVELS = {
  easier: ['Weaker than you', -0.035], even: ['As strong as you', 0], harder: ['Stronger than you', 0.035], best: ['The best it can find', null],
};

// What each plan wants from players, by attribute index in D.attrs, and the shapes it likes.
const WANT = {
  'Press high': { shapes: ['4-3-3', '4-2-3-1', '3-4-3'], want: { stamina: 1, acceleration: 1, tackling: 0.6, tactical_iq: 0.5 } },
  'Keep the ball': { shapes: ['4-3-3', '4-1-4-1', '3-4-3'], want: { passing: 1.2, first_touch: 1, composure: 0.6, scanning: 0.6 } },
  'Hit on the break': { shapes: ['4-4-2', '4-4-1-1', '4-2-3-1'], want: { top_speed: 1.2, acceleration: 1, finishing: 0.6, tackling: 0.4 } },
  'Down the sides': { shapes: ['4-4-2', '4-2-3-1', '3-5-2'], want: { heading: 1, dribbling: 0.8, jumping: 0.6, top_speed: 0.5 } },
  'Go long': { shapes: ['4-4-2', '4-4-1-1', '3-5-2'], want: { strength: 0.9, heading: 1, tackling: 0.5 } },
  'Low block': { shapes: ['4-4-1-1', '3-5-2', '4-1-4-1'], want: { tackling: 1, heading: 0.6, strength: 0.6, top_speed: 0.5 } },
  'Mid block': { shapes: ['4-2-3-1', '4-4-2', '4-1-4-1'], want: { tackling: 0.8, tactical_iq: 0.8, stamina: 0.6 } },
  'Own game': { shapes: ['4-2-3-1', '4-3-3'], want: { tactical_iq: 0.5, passing: 0.4, tackling: 0.4 } },
};

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Draft a team at a target mean level, nobody from `taken`, from the given players. */
export function draft(D, { target, taken, pool, seed }) {
  const R = rng(seed);
  const names = Object.keys(WANT).filter((n) => n !== 'Low block' && n !== 'Own game');
  const plan = names[Math.floor(R() * names.length)];
  const W = WANT[plan];
  const t = emptyTeam('AI team', W.shapes[Math.floor(R() * W.shapes.length)]);
  const idx = Object.entries(W.want).map(([k, w]) => [D.attrs.indexOf(k), w]);
  const free = pool.filter((p) => !taken.has(p.id));
  const used = new Set(), L = labels(D, t.formation);
  // a player for the plan is better at what it wants than his own level says
  const suits = (p) => idx.reduce((s, [i, w]) => s + w * (p.a[i] - p.level), 0);
  const options = {};
  for (const l of L) options[l] = free.map((p) => [p, fit(D, l, p)]).filter(([, f]) => f >= 0.85);
  for (const l of [...L].sort((a, b) => options[a].length - options[b].length)) {
    const want = target === null ? 1 : target + (R() - 0.5) * 0.05;
    const ranked = options[l].filter(([p]) => !used.has(p.id))
      .map(([p, f]) => [p, (target === null ? p.level * 16 : -Math.abs(p.level - want) * 14) + suits(p) * 0.5 + f * 0.8 + R() * 0.25])
      .sort((a, b) => b[1] - a[1]);
    if (!ranked.length) continue;
    t.slots[l] = ranked[0][0].id;
    used.add(ranked[0][0].id);
  }
  // swap single players until the mean level is on target
  if (target !== null) for (let k = 0; k < 40; k++) {
    const off = target - xiLevel(D, t);
    if (Math.abs(off) < 0.0025) break;
    const l = L[Math.floor(R() * L.length)];
    const now = D.byId.get(t.slots[l]);
    if (!now) continue;
    const goal = now.level + off * L.length * 0.5;
    const best = options[l].filter(([p]) => !used.has(p.id)).sort((a, b) => Math.abs(a[0].level - goal) - Math.abs(b[0].level - goal))[0];
    if (best && Math.abs(best[0].level - goal) < Math.abs(now.level - goal)) { used.delete(now.id); used.add(best[0].id); t.slots[l] = best[0].id; }
  }
  const benchPool = target === null ? free : free.filter((p) => p.level <= target + 0.02);
  fillBench(D, t, benchPool);
  setPlan(D, t, plan);
  return t;
}

/** Put a plan's asks and individual jobs on a team, and which three points its talk makes. */
export function setPlan(D, t, plan, extra = {}) {
  t.plan = planOf(plan);
  for (const [id, v] of Object.entries(extra)) t.plan[askOf(id).k] = v;
  t.planName = plan;
  // three points: the first three asks of the plan, the ones that make it what it is
  t.key = ASKS.filter((a) => t.plan[a.k] > 0).slice(0, 3).map((a) => a.k);
  t.instr = {};
  const a = (p, k) => p.a[D.attrs.indexOf(k)];
  for (const [l, role] of D.formations[t.formation]) {
    const p = D.byId.get(t.slots[l]);
    if (!p) continue;
    const c = slotClass(l), wide = plan === 'Down the sides', deep = plan === 'Low block' || plan === 'Hit on the break', keep = plan === 'Keep the ball';
    if (c === 'RB' || c === 'RWB') t.instr[l] = deep ? 'StayBack' : keep && a(p, 'passing') > p.level ? 'Invert' : wide || a(p, 'top_speed') > p.level + 0.08 ? 'Overlap' : undefined;
    else if (c === 'RW' || c === 'RM') t.instr[l] = wide ? 'HugLine' : deep ? 'Track' : a(p, 'finishing') > p.level ? 'CutInside' : undefined;
    else if (l === 'ST' || l === 'RCF') t.instr[l] = keep ? 'DropDeep' : a(p, 'top_speed') > p.level + 0.05 || deep ? 'RunInBehind' : undefined;
    else if (role === 'DM' && l[0] !== 'L' && plan !== 'Press high') t.instr[l] = 'Screen';
    else if (c === 'GK') t.instr[l] = plan === 'Press high' || keep ? 'Sweep' : plan === 'Low block' ? 'OnLine' : undefined;
  }
  for (const k of Object.keys(t.instr)) if (!t.instr[k]) delete t.instr[k];
}

/** What the AI coach sees in your team: one line a point, and how much each plan should gain from it. */
export function scout(D, you) {
  const at = (cls, k) => mean(labels(D, you.formation).filter((l) => cls.includes(slotClass(l))).map((l) => D.byId.get(you.slots[l])).filter(Boolean).map((p) => p.a[D.attrs.indexOf(k)]));
  const lvl = xiLevel(D, you), asked = (id) => you.plan[askOf(id).k] || 0;
  const notes = [], gain = Object.fromEntries(Object.keys(WANT).map((k) => [k, 0]));
  const add = (text, g) => { notes.push(text); for (const [k, v] of Object.entries(g)) gain[k] += v; };
  const pace = at(['CB'], 'top_speed') - lvl, air = at(['CB', 'RB', 'RWB'], 'heading') - lvl, touch = at(['CB', 'DM'], 'first_touch') - lvl;
  if (asked('line') === 1 || asked('meet') === 1) add('Your back line plays high: space behind it.', { 'Hit on the break': 0.25, 'Go long': 0.2 });
  if (pace < -0.06) add('Your center backs are slow for their level: run at them.', { 'Hit on the break': 0.2, 'Go long': 0.05 });
  if (air < 0.05) add('Your back line is weak in the air: cross and play long.', { 'Down the sides': 0.25, 'Go long': 0.15 });
  if (touch < -0.04) add('Your back line and holding player are shaky on the ball: press them.', { 'Press high': 0.25 });
  if (asked('meet') === 5 || asked('line') === 3) add('You sit deep: keep the ball and move you around.', { 'Keep the ball': 0.2, 'Down the sides': 0.15 });
  if (asked('meet') === 1 || asked('lost') === 1) add('You press hard: go over the press.', { 'Go long': 0.15, 'Keep the ball': -0.1, 'Hit on the break': 0.1 });
  if (you.formation.startsWith('3')) add('You play three at the back: attack the space outside them.', { 'Down the sides': 0.15, 'Press high': 0.1 });
  // the trials still pick the plan, so this must not promise its own game (5 Dec QA: "plays its own game", then press high)
  if (!notes.length) notes.push('No clear weakness in your team, so it goes with the plan that did best in its trial matches.');
  return { notes, gain };
}

/** Four plans worth trying: its own first, then the best from the scouting. */
export function candidates(t, gain) {
  return [...new Set([t.planName, ...Object.keys(gain).sort((a, b) => gain[b] - gain[a])])].slice(0, 4);
}

/**
 * Try the plans against your team on the engine and keep the best. One match's goal difference is
 * mostly luck, so shots on target count too, and the scouting breaks near ties. Stops at `budget` ms.
 */
export async function prepare(D, ai, you, venue, play, { budget = 9000, seeds = 5, seed = 1, onStep = () => {} } = {}) {
  const { notes, gain } = scout(D, you);
  const plans = candidates(ai, gain);
  const youSetup = toSetup(D, you);
  youSetup.manual_subs = false;
  const tried = plans.map((name) => {
    const t = structuredClone(ai);
    setPlan(D, t, name);
    return { name, team: t, n: 0, sum: 0, goals: [0, 0], onTarget: [0, 0] };
  });
  const end = performance.now() + budget;
  let done = 0;
  const jobs = [];
  for (let s = 0; s < seeds; s++) for (const c of tried) {
    jobs.push(async () => {
      if (s > 0 && performance.now() > end) return;
      const r = await play(matchInput(youSetup, toSetup(D, c.team, { ai: true }), venue, [], seed * 1000 + s, true));
      const home = venue !== 'away'; // you are team 0 unless you play away
      const [m, o] = home ? [r.meta.stats[1], r.meta.stats[0]] : [r.meta.stats[0], r.meta.stats[1]];
      c.n++;
      c.sum += 0.5 * (m[0] - o[0]) + 0.5 * 0.3 * (m[2] - o[2]);
      c.goals[0] += m[0];
      c.goals[1] += o[0];
      c.onTarget[0] += m[2];
      c.onTarget[1] += o[2];
      onStep(++done, seeds * tried.length);
    });
  }
  await Promise.all(jobs.map((j) => j()));
  for (const c of tried) c.score = c.n ? c.sum / c.n + 0.4 * (gain[c.name] ?? 0) : -9;
  tried.sort((a, b) => b.score - a.score);
  return { notes, tried, team: tried[0].team, second: tried[1]?.name };
}

/** The engine's input for one match; you are the home side unless the venue is 'away'. */
export function matchInput(youSetup, aiSetup, venue, orders, seed, quick = false) {
  const teams = venue === 'away' ? [aiSetup, youSetup] : [youSetup, aiSetup];
  return { setup: { teams, home_crowd: venue !== 'neutral', record: { frame_every: 3, log: true } }, orders, seed, quick };
}

/**
 * What the AI coach changes at a check point (half-time, 60', 75'), from what has happened so far.
 * `now`: {minute, gd, shots: [its, yours], scorers: {yourLineUpIndex: goals}}; st: its own memory.
 * Returns [{text, kinds: [OrderKind...]}]. The engine adds shape changes, substitutions and the way
 * the score changes a team's game on its own.
 */
export function react(D, ai, st, now) {
  const out = [];
  st.plan ??= [...ai.plan];
  const told = (asks, text) => {
    const kinds = [];
    for (const [id, v] of Object.entries(asks)) { const k = askOf(id).k; if (st.plan[k] !== v) { st.plan[k] = v; kinds.push({ SetAsk: [k, v] }); } }
    if (kinds.length) out.push({ text, kinds });
  };
  const plan = (name, text) => told(Object.fromEntries(ASKS.map((a) => [a.id, planOf(name)[a.k]])), text);
  if (now.minute === 45 && now.gd < 0 && st.second && !st.switched) {
    st.switched = true;
    plan(st.second, `switches to ${st.second.toLowerCase()} at half-time`);
  } else if (now.minute === 45 && now.shots[1] - now.shots[0] >= 5) {
    told({ meet: 4, line: 2, block: 1 }, 'tightens up at half-time: it is giving away too many shots');
  } else if (now.minute === 60 && now.gd < 0) {
    told({ meet: 1, line: 1, lost: 1 }, 'pushes up and presses');
  } else if (now.minute === 75 && now.gd < 0) {
    told({ meet: 1, line: 1, exit: 3, box: 5, wide_ball: 1, stay_back: 1, shots: 3 }, 'throws men forward');
  } else if (now.minute === 75 && now.gd === 1) {
    told({ meet: 4, line: 3, block: 1, lost: 3, won: 1, stay_up: 2 }, 'protects the lead and looks for the counter');
  }
  const top = Object.entries(now.scorers).sort((a, b) => b[1] - a[1])[0];
  if (top && !st.marking) {
    const L = D.formations[ai.formation];
    const k = L.findIndex(([, role]) => role === 'DM') >= 0 ? L.findIndex(([, role]) => role === 'DM') : 2;
    st.marking = true;
    out.push({ text: 'puts a man on your scorer', mark: Number(top[0]), kinds: [{ SetInstr: [k, { ManMark: Number(top[0]) }] }] });
  }
  return out;
}
