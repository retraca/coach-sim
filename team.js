// Teams: who fits which slot, the style dials, and the engine's TeamSetup. No DOM.
// A team: { name, formation, slots: {label: playerId}, bench: [ids], dials, principles, instr: {label: name | 'mark:K'} }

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

// ---- style ----
// Dials run 0 to 100. line 36 / press 25 / width 49 is the engine's mid block, 71 / 58 / 90 its high press.
export const DIALS = [
  ['line', 'Defensive line', 'Deep', 'High'],
  ['press', 'Pressing', 'Hold off', 'Press at once'],
  ['width', 'Width without the ball', 'Narrow', 'Wide'],
  ['direct', 'Passing', 'Keep the ball', 'Go direct'],
  ['cross', 'Crossing', 'Rarely', 'Whenever wide'],
  ['shoot', 'Shooting', 'Clear chances only', 'On sight'],
  ['counter', 'After winning the ball', 'Settle', 'Counter at once'],
];
export const PRESETS = {
  Balanced: { line: 36, press: 25, width: 49, direct: 50, cross: 50, shoot: 50, counter: 50 },
  'High press': { line: 71, press: 58, width: 80, direct: 30, cross: 50, shoot: 50, counter: 60 },
  Possession: { line: 60, press: 40, width: 60, direct: 12, cross: 35, shoot: 32, counter: 25 },
  'Counter-attack': { line: 18, press: 20, width: 40, direct: 70, cross: 45, shoot: 55, counter: 92 },
  'Wing play': { line: 45, press: 30, width: 62, direct: 48, cross: 90, shoot: 45, counter: 50 },
  Direct: { line: 40, press: 35, width: 52, direct: 92, cross: 65, shoot: 62, counter: 70 },
  'Low block': { line: 15, press: 20, width: 40, direct: 60, cross: 45, shoot: 50, counter: 75 },
};
export const PRINCIPLES = [
  ['P1PressFullBack', 'Jump on the pass to their full back'],
  ['P2FreePlayer', 'Find the free player'],
  ['P3ThirdMan', 'Third-man runs'],
  ['P4StepUp', 'Back line steps up together'],
  ['P5CounterPress', 'Win it back within five seconds'],
  ['P6MidBlock', 'Drop into shape when beaten'],
];
export const BASE_PRINCIPLES = [false, true, true, true, false, true];
export const PRESET_PRINCIPLES = { 'High press': [true, true, true, true, true, false] };
export const principlesFor = (preset) => [...(PRESET_PRINCIPLES[preset] || BASE_PRINCIPLES)];
const r2 = (x) => Math.round(x * 100) / 100;
/** Engine values in OrderKind::SetDial order. */
export function dialValues(d) {
  const L = d.line / 100;
  return [r2(20 + 14 * L), r2(35.8 + 17.1 * L), r2(37.1 - 14.3 * L), r2(8 + 12 * d.press / 100), r2(0.46 + 0.32 * d.width / 100),
    r2(d.direct / 100), r2(d.cross / 100), r2(d.shoot / 100), r2(d.counter / 100)];
}

// ---- individual instructions ----
export const INSTR = {
  Overlap: ['Overlap', ['RB', 'RWB']], StayBack: ['Stay back', ['RB', 'RWB']], Invert: ['Step into midfield', ['RB', 'RWB']],
  HugLine: ['Stay wide', ['RW', 'RM']], CutInside: ['Cut inside', ['RW', 'RM']],
  RunInBehind: ['Run in behind', ['ST']], DropDeep: ['Drop deep', ['ST']], Screen: ['Screen the defense', ['DM']],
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
  return { name, formation, slots: {}, bench: [], preset: 'Balanced', dials: { ...PRESETS.Balanced }, principles: [...BASE_PRINCIPLES], instr: {} };
}
export const isFull = (D, t) => labels(D, t.formation).every((l) => D.byId.has(t.slots[l]));
export function xiLevel(D, t) {
  const ps = labels(D, t.formation).map((l) => D.byId.get(t.slots[l])).filter(Boolean);
  return ps.length ? ps.reduce((s, p) => s + p.level, 0) / ps.length : 0;
}

/** A change of shape keeps the eleven and puts each man where he fits best. */
export function reshape(D, t, formation) {
  const ids = labels(D, t.formation).map((l) => t.slots[l]).filter(Boolean);
  const old = t.slots, oldInstr = t.instr;
  t.formation = formation;
  t.slots = place(D, formation, ids);
  t.instr = {};
  for (const [l, id] of Object.entries(t.slots)) {
    const was = Object.keys(old).find((k) => old[k] === id);
    const v = oldInstr[was];
    if (v && (v.startsWith('mark:') ? l !== 'GK' : instrFor(D, formation, l).some(([k]) => k === v))) t.instr[l] = v;
  }
}

// ---- the engine's setup ----
function attrs(D, p) {
  const a = {};
  D.attrs.forEach((k, i) => { a[k] = p.a[i]; });
  a.height = p.height;
  return a;
}
export function toSetup(D, t, { ai = false, name = t.name } = {}) {
  const used = new Set();
  const shirt = (want) => {
    let n = want;
    if (!n || n > 99 || used.has(n)) for (n = 2; used.has(n); n++);
    used.add(n);
    return n;
  };
  const man = (p, role, instr) => ({ id: p.id, role, shirt: shirt(p.shirt), attrs: attrs(D, p),
    // a principle that is off is still half known, so switching it on in a match works, only less well
    mastery: t.principles.map((on) => (on ? 0.75 : 0.5)), emax: 0.8, instr, name: p.name });
  const v = dialValues(t.dials);
  return {
    name,
    players: D.formations[t.formation].map(([l, role]) => man(D.byId.get(t.slots[l]), role, instrEngine(t.instr[l]))),
    style: { name: t.preset || 'custom', line_lo: v[0], line_hi: v[1], line_depth: v[2], press_dist: v[3], compact: v[4], directness: v[5], crossing: v[6], shooting: v[7], counter: v[8] },
    active: t.principles, formation: t.formation, ai_coach: ai, manual_subs: !ai,
    bench: t.bench.filter(Boolean).map((id) => { const p = D.byId.get(id); return man(p, p.role, 'None'); }),
  };
}
