// The club cups outside Europe inside a season (v1.1 row 12 step 2a): the Copa Libertadores and Sudamericana, the
// CONCACAF Champions Cup and Leagues Cup, the AFC Champions League Elite and Two, each in its real format
// (research/13-club-cups-outside-europe.md; the pack's cc from tools/players/cc_clubs.py). season.js owns the calendar,
// the fixtures and the ties and hands its helpers over (H: addFx, addTie), so this file imports nothing from it. Plain
// data and pure functions over the season's dice. (P) published, (E) our estimate.
import { phaseTable } from './europe.js';

const shuffled = (rnd, xs) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const LETTERS = 'ABCDEFGH';
/** Each competition's stages in play order (the pack's stages carry the dates). */
export const STAGES = {
  lib: ['fs', 'ss', 'ts', 'groups', 'r16', 'qf', 'sf', 'final'],
  sud: ['fs', 'groups', 'po', 'r16', 'qf', 'sf', 'final'],
  ccc: ['r1', 'r16', 'qf', 'sf', 'final'],
  lc: ['p1', 'qf', 'sf', 'third', 'final'],
  acle: ['league', 'r16', 'qf', 'sf', 'final'],
  acl2: ['groups', 'r16', 'qf', 'sf', 'final'],
};
/** Where a level tie gets extra time (P, research 13 section 1): the Libertadores and Sudamericana only in the final
 * (two-legged ties go straight to penalties), the Leagues Cup never, the others in every knockout round. */
const ET = { lib: ['final'], sud: ['final'], lc: [] };
const etOf = (key, st) => (ET[key] ? ET[key].includes(st) : true);
/** The stages a coach's board can set as the aim, in order (reaching it meets the aim). */
export const LADDER = {
  lib: ['groups', 'r16', 'qf', 'sf', 'final'],
  sud: ['groups', 'r16', 'qf', 'sf', 'final'],
  ccc: ['r16', 'qf', 'sf', 'final'],
  lc: ['qf', 'sf', 'final'],
  acle: ['r16', 'qf', 'sf', 'final'],
  acl2: ['r16', 'qf', 'sf', 'final'],
};
const TABLES = new Set(['groups', 'league', 'p1']);
export const isTable = (st) => TABLES.has(st.key);

/** A competition for season.js plan: spec (career.js ccFor) with each stage's slots ([[round, ...] a leg or matchday])
 * already on the season's calendar. */
export function make(spec, stages) {
  return {
    key: spec.key, name: spec.name, conf: spec.conf, venue: spec.venue ?? null, edge: spec.edge, away: Boolean(spec.away), mine: Boolean(spec.mine),
    clubs: spec.clubs, entry: spec.entry, assoc: spec.assoc, region: spec.region ?? null, lg: spec.lg ?? {}, str: spec.str, k: spec.k ?? {},
    fx: spec.fx ?? null, groups0: spec.groups ?? null, late: spec.late ?? null,
    stages: stages.map((s) => ({ key: s.key, name: s.name, legs: s.legs, slots: s.slots, made: false, ties: [], fx: [], groups: null, table: null })),
    at: 0, seed: {}, done: false, winner: null, second: null, third: null, drops: {},
  };
}

// ---------- reading ----------
const tiesOf = (S, st) => st.ties.map((i) => S.ties[i]);
const fxOf = (S, st) => st.fx.map((i) => S.fixtures[i]);
export const stageDone = (S, st) => st.made && st.ties.every((i) => S.ties[i].w) && st.fx.every((i) => S.fixtures[i].s);
const byStr = (U) => (a, b) => (U.str[b] ?? 0) - (U.str[a] ?? 0) || a.localeCompare(b);
const strong = (U, x, y) => (byStr(U)(x, y) <= 0 ? [x, y] : [y, x]);
const entrants = (U, key) => U.clubs.filter((n) => U.entry[n] === key);
const stOf = (U, key) => U.stages.find((s) => s.key === key);
/** A group's (or region's, or league's) table so far: europe.js phaseTable (UEFA's tie-breakers, E for these cups). */
export function groupRows(S, U, st, gi) {
  const names = st.groups[gi];
  return phaseTable(names, fxOf(S, st).filter((f) => f.g === gi && f.s), {});
}
/** The Leagues Cup's phase-one table of one league (P: 3 points a win, 2 a shootout win, 1 a shootout loss; then goal
 * difference and goals, E after that the stronger club). */
export function lcRows(S, U, league) {
  const st = stOf(U, 'p1'), rows = new Map(U.clubs.filter((n) => U.lg[n] === league).map((n) => [n, { club: n, p: 0, w: 0, sw: 0, sl: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
  for (const T of tiesOf(S, st)) {
    const f = S.fixtures[T.fx[0]];
    if (!f.s) continue;
    for (const [me, x, y, pk] of [[f.h, f.s[0], f.s[1], f.pen ? f.pen[0] - f.pen[1] : 0], [f.a, f.s[1], f.s[0], f.pen ? f.pen[1] - f.pen[0] : 0]]) {
      const r = rows.get(me);
      if (!r) continue;
      r.p++; r.gf += x; r.ga += y;
      if (x !== y) { r[x > y ? 'w' : 'l']++; r.pts += x > y ? 3 : 0; } else if (pk) { r[pk > 0 ? 'sw' : 'sl']++; r.pts += pk > 0 ? 2 : 1; }
    }
  }
  return [...rows.values()].sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || byStr(U)(a.club, b.club));
}
/** A club's record in the competition so far (points a match, then goal difference): who hosts where the rules give
 * the better record the home leg (the Champions Cup, E for the Leagues Cup's and ACL Two's knockouts). */
function rec(S, U, club) {
  let p = 0, pts = 0, gd = 0;
  for (const f of S.fixtures) {
    if (f.cc !== U.key || !f.s || (f.h !== club && f.a !== club)) continue;
    const [x, y] = f.h === club ? f.s : [f.s[1], f.s[0]];
    p++; pts += x > y ? 3 : x === y ? 1 : 0; gd += x - y;
  }
  return [p ? pts / p : 0, gd];
}
const better = (S, U, x, y) => { const a = rec(S, U, x), b = rec(S, U, y); return a[0] !== b[0] ? (a[0] > b[0] ? [x, y] : [y, x]) : a[1] !== b[1] ? (a[1] > b[1] ? [x, y] : [y, x]) : strong(U, x, y); };

// ---------- making the stages ----------
/** The day slot of a stage's leg l for tie j: a region's own night where the stage has two (the ACL's West and East),
 * else the stage's nights in turn. */
function slotOf(U, st, l, j, club) {
  const ds = st.slots[l];
  if (U.region && ds.length === 2 && st.key !== 'league') return ds[U.region[club] === 'E' ? 1 : 0];
  return ds[j % ds.length];
}
function tie(S, U, H, si, j, hi, lo, extra = {}, leg0 = 0) {
  const st = U.stages[si], legs = st.legs > 2 ? 1 : st.legs, slots = Array.from({ length: legs }, (_, l) => slotOf(U, st, l + leg0, j, hi));
  const T = H.addTie(S, { hi, lo, et: etOf(U.key, st.key), pens: true, away: U.away && legs === 2, cc: U.key, k: si, ...extra }, legs, slots, { cc: U.key, k: si, t: -1 });
  st.ties.push(T);
  return T;
}
/** Pairs drawn at random, the stronger club at home in the second leg (E: the real draws pair seeded with unseeded,
 * and the seed hosts the second leg). */
function drawPairs(rnd, U, xs) {
  const a = shuffled(rnd, xs), out = [];
  for (let i = 0; i + 1 < a.length; i += 2) out.push(strong(U, a[i], a[i + 1]));
  return out;
}
/** Groups of four from pots by strength (P: pots by the confederation's club ranking, E: strength stands in for it),
 * no two clubs of one association in a group where the draw allows; `late` (the Libertadores' third-stage winners)
 * fill the last pot and may meet their own association (P). */
function drawGroups(rnd, U, clubs, late = []) {
  const n = (clubs.length + late.length) / 4, srt = [...clubs].sort(byStr(U)).concat(late), pots = [0, 1, 2, 3].map((i) => srt.slice(i * n, i * n + n));
  let best = null, bad = Infinity;
  for (let t = 0; t < 200 && bad > 0; t++) {
    const gs = Array.from({ length: n }, () => []);
    let b = 0;
    for (const [pi, pot] of pots.entries()) {
      const free = shuffled(rnd, gs.map((_, i) => i));
      for (const club of shuffled(rnd, pot)) {
        const ok = (gi) => pi === 3 && late.includes(club) ? true : !gs[gi].some((x) => U.assoc[x] === U.assoc[club]);
        const k = free.findIndex(ok), gi = free.splice(k >= 0 ? k : 0, 1)[0];
        if (k < 0) b++;
        gs[gi].push(club);
      }
    }
    if (b < bad) { bad = b; best = gs; }
  }
  return best;
}
/** A group of four's six matchdays (E: each pair home and away, as the real groups play): a-b c-d, d-a b-c, a-c d-b,
 * b-a d-c, a-d c-b, c-a b-d. */
const ROUND4 = [[[0, 1], [2, 3]], [[3, 0], [1, 2]], [[0, 2], [3, 1]], [[1, 0], [3, 2]], [[0, 3], [2, 1]], [[2, 0], [1, 3]]];
function groupStage(S, U, H, si, groups) {
  const st = U.stages[si];
  st.groups = groups;
  groups.forEach((g, gi) => ROUND4.forEach((pairs, md) => pairs.forEach(([x, y]) => {
    st.fx.push(H.addFx(S, { r: slotOf(U, st, md, gi, g[x]), h: g[x], a: g[y], cc: U.key, k: si, md, g: gi, t: -1 }));
  })));
}
/** A stage built on real fixtures (the ACL's 2026/27 league stage and groups, or their pattern with his league's clubs
 * in a later season): rows [home, away, matchday, day, group]. */
function fixtureStage(S, U, H, si, groups, gOf) {
  const st = U.stages[si];
  st.groups = groups;
  for (const [h, a, md, day] of U.fx) {
    const ds = st.slots[md], r = ds.find((x) => S.rounds[x].day === day) ?? ds[0];
    st.fx.push(H.addFx(S, { r, h, a, cc: U.key, k: si, md, g: gOf(h), t: -1 }));
  }
}
const winners = (S, st) => tiesOf(S, st).map((T) => T.w);
const losers = (S, st) => tiesOf(S, st).map((T) => (T.w === T.hi ? T.lo : T.hi));
/** Group places once the group stage is done: places[p] = the clubs p-th in their group, in group order. */
function places(S, U, st) {
  const out = [[], [], [], []];
  st.groups.forEach((_, gi) => groupRows(S, U, st, gi).forEach((r, p) => { if (p < 4) out[p].push(r.club); }));
  return out;
}
/** Clubs in one list ranked by their group record (P: CONMEBOL seeds the round of 16 on, 1st to 16th, by points, goal
 * difference and goals in the groups). */
function ranked(S, U, st, clubs) {
  const rows = new Map(st.groups.flatMap((_, gi) => groupRows(S, U, st, gi).map((r) => [r.club, r])));
  const k = (x) => rows.get(x) ?? { pts: 0, gf: 0, ga: 0 };
  return [...clubs].sort((a, b) => k(b).pts - k(a).pts || k(b).gf - k(b).ga - (k(a).gf - k(a).ga) || k(b).gf - k(a).gf || byStr(U)(a, b));
}
/** The next round from the last round's winners in tie order: neighbours meet, the better seed (lower number, or the
 * better record where the comp has no seeds) at home in the second leg. */
function nextRound(S, U, H, si, prev, host) {
  const w = winners(S, prev);
  for (let j = 0; j + 1 < w.length; j += 2) { const [hi, lo] = host(w[j], w[j + 1]); tie(S, U, H, si, j / 2, hi, lo); }
}
const bySeed = (U) => (x, y) => ((U.seed[x] ?? 99) <= (U.seed[y] ?? 99) ? [x, y] : [y, x]);
/** A round-of-16 draw: winners of one list against the other list, never a club of the same group (P), shuffled until
 * none is (the winners host the second leg). */
function crossDraw(rnd, S, U, st, top, low) {
  const gOf = new Map((st?.groups ?? []).flatMap((g, gi) => g.map((x) => [x, gi])));
  let o = shuffled(rnd, low);
  for (let t = 0; t < 100 && top.some((x, i) => gOf.get(x) != null && gOf.get(x) === gOf.get(o[i])); t++) o = shuffled(rnd, low);
  return top.map((x, i) => [x, o[i]]);
}

/** The competition's next step, once what it waits on is in: returns true when it made something. all: the season's
 * competitions (the Sudamericana takes the Libertadores' third-stage losers and group 3rds; the Champions Cup's field
 * waits on the Leagues Cup's top three). */
export function step(S, U, ctx, H, all) {
  if (U.done) return false;
  const si = U.at, st = U.stages[si], prev = si > 0 ? U.stages[si - 1] : null;
  if (prev && !stageDone(S, prev)) return false;
  if (!st) {
    if (U.stages.some((x) => !stageDone(S, x))) return false;
    const fin = U.stages.at(-1), T = S.ties[fin.ties[0]];
    U.done = true; U.winner = T.w; U.second = T.w === T.hi ? T.lo : T.hi;
    const th = stOf(U, 'third');
    if (th) U.third = S.ties[th.ties[0]].w;
    return true;
  }
  const rnd = ctx.rnd, lib = all.find((x) => x.key === 'lib');
  const made = MAKE[U.key](S, U, H, si, st, prev, rnd, { lib, lc: all.find((x) => x.key === 'lc') });
  if (!made) return false;
  st.made = true;
  U.at++;
  // the Leagues Cup's third place and final are one day: both made once the semi-finals are in
  if (U.key === 'lc' && st.key === 'third') { U.stages[U.at].made = true; U.at++; }
  return true;
}
const MAKE = {
  lib(S, U, H, si, st, prev, rnd) {
    switch (st.key) {
      case 'fs': drawPairs(rnd, U, entrants(U, 'fs')).forEach(([hi, lo], j) => tie(S, U, H, si, j, hi, lo)); return true;
      case 'ss': drawPairs(rnd, U, [...entrants(U, 'ss'), ...winners(S, prev)]).forEach(([hi, lo], j) => tie(S, U, H, si, j, hi, lo)); return true;
      case 'ts': drawPairs(rnd, U, winners(S, prev)).forEach(([hi, lo], j) => tie(S, U, H, si, j, hi, lo)); return true;
      case 'groups': {
        // P: the third-stage losers go to the Sudamericana's groups
        U.drops.groups = losers(S, prev);
        groupStage(S, U, H, si, drawGroups(rnd, U, entrants(U, 'groups'), winners(S, prev)));
        return true;
      }
      case 'r16': {
        const p = places(S, U, prev);
        U.drops.po = p[2];
        const top = ranked(S, U, prev, p[0]), low = ranked(S, U, prev, p[1]);
        [...top, ...low].forEach((x, i) => { U.seed[x] = i + 1; });
        crossDraw(rnd, S, U, prev, top, low).forEach(([hi, lo], j) => tie(S, U, H, si, j, hi, lo));
        return true;
      }
      case 'final': { const [hi, lo] = bySeed(U)(...winners(S, prev)); tie(S, U, H, si, 0, hi, lo, { n: 1 }); return true; }
      default: nextRound(S, U, H, si, prev, bySeed(U)); return true;
    }
  },
  sud(S, U, H, si, st, prev, rnd, { lib }) {
    switch (st.key) {
      case 'fs': {
        // P: first-stage ties within one association
        const by = {};
        for (const x of shuffled(rnd, entrants(U, 'fs'))) (by[U.assoc[x]] ??= []).push(x);
        const left = [], ps = [];
        for (const xs of Object.values(by)) { for (let i = 0; i + 1 < xs.length; i += 2) ps.push(strong(U, xs[i], xs[i + 1])); if (xs.length % 2) left.push(xs.at(-1)); }
        ps.push(...drawPairs(rnd, U, left));
        ps.forEach(([hi, lo], j) => tie(S, U, H, si, j, hi, lo));
        return true;
      }
      case 'groups': {
        const from = lib ? lib.drops.groups : [];
        if (lib && !from) return false;
        const xs = [...entrants(U, 'groups'), ...winners(S, prev), ...from];
        adopt(U, lib, from, 'groups');
        groupStage(S, U, H, si, drawGroups(rnd, U, xs));
        return true;
      }
      case 'po': {
        // P: the group runners-up host the Libertadores' group 3rds in the second leg
        const from = lib ? lib.drops.po : shuffled(rnd, places(S, U, prev)[2]).slice(0, 8);
        if (!from) return false;
        const p = places(S, U, prev), top = ranked(S, U, prev, p[0]), sec = ranked(S, U, prev, p[1]);
        [...top, ...sec, ...from].forEach((x, i) => { U.seed[x] = i + 1; });
        U.top = top;
        if (lib) adopt(U, lib, from, 'po');
        const low = shuffled(rnd, from);
        sec.forEach((x, j) => tie(S, U, H, si, j, x, low[j]));
        return true;
      }
      case 'r16': crossDraw(rnd, S, U, null, U.top, winners(S, prev)).forEach(([hi, lo], j) => tie(S, U, H, si, j, hi, lo)); return true;
      case 'final': { const [hi, lo] = bySeed(U)(...winners(S, prev)); tie(S, U, H, si, 0, hi, lo, { n: 1 }); return true; }
      default: nextRound(S, U, H, si, prev, bySeed(U)); return true;
    }
  },
  ccc(S, U, H, si, st, prev, rnd, { lc }) {
    switch (st.key) {
      case 'r1': {
        // a later season's field waits on the Leagues Cup: its top three of his league come first (P: the winner, the
        // runner-up and the third place qualify)
        if (U.late) {
          if (lc && !lc.done) return false;
          const first = lc ? [lc.winner, lc.second, lc.third].filter((x) => U.late.queue.includes(x)) : [];
          const q = [...first, ...U.late.queue.filter((x) => !first.includes(x))];
          const pos = U.late.slots.map((o) => U.clubs.indexOf(o)), ent = U.late.slots.map((o) => U.entry[o]);
          pos.forEach((at, i) => { if (q[i] && at >= 0) { U.clubs[at] = q[i]; U.entry[q[i]] = ent[i]; } });
          U.late = null;
        }
        const xs = entrants(U, 'r1').sort(byStr(U)), half = xs.length / 2, top = xs.slice(0, half), low = shuffled(rnd, xs.slice(half));
        top.forEach((hi, j) => tie(S, U, H, si, j, hi, low[j]));
        return true;
      }
      case 'r16': {
        // P: the five clubs entering here go into matchups 1, 5, 8, 4 and 2 by the confederation's ranking
        const byes = entrants(U, 'r16').sort(byStr(U)), w = shuffled(rnd, winners(S, prev)), at = [0, 4, 7, 3, 1], out = Array(8).fill(null);
        byes.forEach((b, i) => { out[at[i]] = [b, w.shift()]; });
        for (let j = 0; j < 8; j++) if (!out[j]) out[j] = strong(U, w.shift(), w.shift());
        out.forEach(([hi, lo], j) => tie(S, U, H, si, j, hi, lo));
        return true;
      }
      case 'final': { const [hi, lo] = better(S, U, ...winners(S, prev)); tie(S, U, H, si, 0, hi, lo); return true; }
      default: nextRound(S, U, H, si, prev, (x, y) => better(S, U, x, y)); return true;
    }
  },
  lc(S, U, H, si, st, prev) {
    switch (st.key) {
      case 'p1': {
        // E: each MLS club hosts three Liga MX clubs a third of the field apart in strength (P: three matches against
        // the other league, all in the United States and Canada)
        const m = U.clubs.filter((n) => U.lg[n] === 'MLS').sort(byStr(U)), x = U.clubs.filter((n) => U.lg[n] !== 'MLS').sort(byStr(U)), k = m.length;
        for (let r = 0; r < 3; r++) m.forEach((hi, i) => { const T = tie(S, U, H, si, i, hi, x[(i + Math.round((r * k) / 3)) % k], { p1: 1 }, r); S.fixtures[S.ties[T].fx[0]].md = r; });
        return true;
      }
      case 'qf': {
        const m = lcRows(S, U, 'MLS').map((r) => r.club), x = lcRows(S, U, 'Liga MX').map((r) => r.club);
        U.p1 = { MLS: m, 'Liga MX': x };
        [...m.slice(0, 4), ...x.slice(0, 4)].forEach((n, i) => { U.seed[n] = i < 4 ? 2 * i + 1 : 2 * (i - 4) + 2; });
        for (let i = 0; i < 4; i++) tie(S, U, H, si, i, m[i], x[3 - i]);
        return true;
      }
      case 'sf': { const w = winners(S, prev); [[w[0], w[3]], [w[1], w[2]]].forEach(([a, b], j) => { const [hi, lo] = bySeed(U)(a, b); tie(S, U, H, si, j, hi, lo); }); return true; }
      case 'third': {
        const [a, b] = losers(S, prev), [c, d] = winners(S, prev), [h1, l1] = bySeed(U)(a, b), [h2, l2] = bySeed(U)(c, d);
        tie(S, U, H, si, 0, h1, l1);
        tie(S, U, H, si + 1, 0, h2, l2);
        U.stages[si + 1].made = true;
        return true;
      }
      default: return false;
    }
  },
  acle(S, U, H, si, st, prev) {
    switch (st.key) {
      case 'league': { const reg = ['W', 'E'], gs = reg.map((r) => U.clubs.filter((n) => U.region[n] === r)); fixtureStage(S, U, H, si, gs, (h) => reg.indexOf(U.region[h])); return true; }
      case 'r16': {
        // P: the top eight of each region, 1st v 8th, 2nd v 7th, 3rd v 6th, 4th v 5th, the higher place at home second
        prev.table = prev.groups.map((_, gi) => groupRows(S, U, prev, gi).map((r) => r.club));
        prev.table.forEach((o) => o.slice(0, 8).forEach((x, i) => { U.seed[x] = i + 1; }));
        let j = 0;
        for (const o of prev.table) for (let i = 0; i < 4; i++) tie(S, U, H, si, j++, o[i], o[7 - i]);
        return true;
      }
      case 'qf': {
        // E: West tie j's winner meets East tie j's (P: the finals are cross-region, centralised in Saudi Arabia, where
        // a Saudi club has the home crowd)
        const w = winners(S, prev);
        for (let j = 0; j < 4; j++) finalsTie(S, U, H, si, j, w[j], w[j + 4]);
        return true;
      }
      default: { const w = winners(S, prev); for (let j = 0; j + 1 < w.length; j += 2) finalsTie(S, U, H, si, j / 2, w[j], w[j + 1]); return true; }
    }
  },
  acl2(S, U, H, si, st, prev) {
    switch (st.key) {
      case 'groups': {
        const ks = Object.keys(U.groups0).sort(), at = new Map(ks.flatMap((k, gi) => U.groups0[k].map((x) => [x, gi])));
        fixtureStage(S, U, H, si, ks.map((k) => U.groups0[k]), (h) => at.get(h));
        return true;
      }
      case 'r16': {
        // P: per region A1-B2, B1-A2, C1-D2, D1-C2; the group winner at home in the second leg
        const p = prev.groups.map((_, gi) => groupRows(S, U, prev, gi).map((r) => r.club));
        const firsts = ranked(S, U, prev, p.map((o) => o[0])), seconds = ranked(S, U, prev, p.map((o) => o[1]));
        [...firsts, ...seconds].forEach((x, i) => { U.seed[x] = i + 1; });
        for (let g = 0; g < p.length; g += 2) { tie(S, U, H, si, g, p[g][0], p[g + 1][1]); tie(S, U, H, si, g + 1, p[g + 1][0], p[g][1]); }
        return true;
      }
      case 'final': { const [hi, lo] = better(S, U, ...winners(S, prev)); tie(S, U, H, si, 0, hi, lo); return true; }
      default: nextRound(S, U, H, si, prev, bySeed(U)); return true;
    }
  },
};
/** The Libertadores' clubs that drop into the Sudamericana join its field at their stage, with what the Libertadores
 * knew of them (strength, association, league, the offset's factor). */
function adopt(U, lib, xs, key) {
  if (!lib) return;
  for (const x of xs) {
    if (!U.clubs.includes(x)) U.clubs.push(x);
    U.entry[x] = key;
    for (const f of ['str', 'assoc', 'lg', 'k']) if (lib[f]?.[x] !== undefined) U[f][x] = lib[f][x];
  }
}
/** An ACL Elite finals match (one match): a Saudi club against a club of another country plays at home (P: the finals
 * are in Saudi Arabia), any other pairing on neutral ground. */
function finalsTie(S, U, H, si, j, x, y) {
  const kx = U.assoc[x] === 'KSA', ky = U.assoc[y] === 'KSA';
  if (kx !== ky) return tie(S, U, H, si, j, kx ? x : y, kx ? y : x);
  const [hi, lo] = bySeed(U)(x, y);
  return tie(S, U, H, si, j, hi, lo, { n: 1 });
}

// ---------- reading a run ----------
/** A match in words: "Copa Libertadores, group stage, matchday 3 of 6", "CONCACAF Champions Cup, quarter-finals,
 * second leg", "Leagues Cup, phase one, match 2 of 3", "AFC Champions League Elite final". */
export function whatOf(S, U, f) {
  const st = U.stages[f.k], T = f.tie != null ? S.ties[f.tie] : null;
  if (st.key === 'final') return `${U.name} final`;
  if (st.key === 'third') return `${U.name}, third-place match`;
  if (T?.p1) return `${U.name}, ${st.name.toLowerCase()}, match ${(f.md ?? 0) + 1} of 3`;
  if (f.md != null) return `${U.name}, ${st.name.toLowerCase()}${st.key === 'groups' ? ` (group ${LETTERS[f.g]})` : ''}, matchday ${f.md + 1} of ${st.slots.length}`;
  const leg = T && T.fx.length > 1 ? (S.fixtures[T.fx[0]] === f ? ', first leg' : ', second leg') : '';
  return `${U.name}, ${st.name.toLowerCase()}${leg}`;
}
/** How far a club went: si the index of the deepest stage it played in (-1 not yet; the Leagues Cup's third-place
 * match counts as its semi-final), won, out (it is out of the competition: a tie lost, or its group or table done and
 * the next stage made without it), gp its place in its group, region or league table once that stage is done. null
 * when the club is not in the competition. */
export function run(S, U, club) {
  if (!U.clubs.includes(club)) return null;
  if (U.winner === club) return { si: U.stages.length - 1, won: true, out: false, gp: null };
  let si = -1, out = false, gp = null;
  for (const [i, st] of U.stages.entries()) {
    if (!st.made || st.key === 'third') continue;
    const T = tiesOf(S, st).find((x) => x.hi === club || x.lo === club), g = st.groups ? st.groups.findIndex((x) => x.includes(club)) : -1;
    if (!T && g < 0) continue;
    si = i;
    gp = null;
    if (g >= 0) {
      const done = stageDone(S, st);
      if (done) gp = groupRows(S, U, st, g).findIndex((r) => r.club === club) + 1;
      out = done && Boolean(U.stages[i + 1]?.made);
    } else if (T.p1) {
      const o = U.p1?.[U.lg[club]];
      gp = o ? o.indexOf(club) + 1 : null;
      out = Boolean(o);
    } else out = Boolean(T.w && T.w !== club);
  }
  return { si, won: false, out, gp };
}
/** Where a run reached on the board's ladder (LADDER): the index of the deepest ladder stage it played in, the
 * ladder's length when it won, -1 before the first. */
export function ladderAt(U, r) {
  if (!r || r.si < 0) return -1;
  if (r.won) return LADDER[U.key].length;
  let at = -1;
  LADDER[U.key].forEach((k, i) => { if (U.stages.findIndex((s) => s.key === k) <= r.si) at = i; });
  return at;
}
/** Every competition's prize for a run (P, research 13 section 6, USD): what a club has earned at this point. Money
 * for each home match in the qualifying stages, each match or win in the groups, and each round reached. */
const USD = {
  lib: { home: { fs: 0.4e6, ss: 0.5e6, ts: 0.6e6 }, groups: 1e6, win: 0.34e6, reach: { r16: 1.25e6, qf: 1.7e6, sf: 2.3e6, final: 7e6 }, won: 25e6 },
  sud: { home: { fs: 0.225e6 }, away: { fs: 0.25e6 }, groups: 0.3e6, win: 0.125e6, reach: { po: 0.5e6, r16: 0.6e6, qf: 0.7e6, sf: 0.8e6, final: 2.5e6 }, won: 10e6 },
  ccc: { reach: {}, won: 5e6 },
  lc: { match: 0.1e6, win: 0.05e6, reach: { final: 1e6 }, third: 0.5e6, won: 2e6 },
  acle: { join: 0.8e6, win: 0.1e6, reach: { r16: 0.2e6, qf: 0.4e6, sf: 0.6e6, final: 4e6 }, won: 10e6, cut: 0.95 },
  acl2: { join: 0.3e6, win: 0.05e6, reach: { r16: 0.08e6, qf: 0.16e6, sf: 0.24e6, final: 1e6 }, won: 2.5e6 },
};
/** A club's prize money so far in a competition, in euros (USD at 0.86, E). The round reached pays when the club is in
 * it (the runner-up's sum is paid on reaching the final, the champion's on top of it when it wins: the totals are the
 * published runner-up and champion amounts). */
export function prize(S, U, club) {
  const P = USD[U.key], r = run(S, U, club);
  if (!P || !r || r.si < 0) return 0;
  let x = P.join ?? 0;
  for (const f of S.fixtures) {
    if (f.cc !== U.key || !f.s || (f.h !== club && f.a !== club)) continue;
    const st = U.stages[f.k], me = f.h === club ? f.s[0] - f.s[1] : f.s[1] - f.s[0];
    if (f.h === club && P.home?.[st.key]) x += P.home[st.key];
    if (f.a === club && P.away?.[st.key]) x += P.away[st.key];
    if (P.match && TABLES.has(st.key)) x += P.match;
    if (P.win && TABLES.has(st.key) && me > 0) x += P.win;
  }
  for (const [i, st] of U.stages.entries()) {
    if (i > r.si) break;
    if (st.key === 'groups' && P.groups) x += P.groups;
    if (P.reach[st.key]) x += P.reach[st.key];
  }
  if (U.done && U.third === club && P.third) x += P.third;
  if (r.won) x += P.won - (P.reach.final ?? 0);
  return Math.round(x * (P.cut ?? 1) * 0.86);
}
export { LETTERS };
