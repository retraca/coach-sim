// The UEFA club competitions (v1.1 row 7): the league phase's draw and matchdays, its table, and the knockout ties
// from its ranks. Pure functions over plain data (no DOM, no career state); careercheck.mjs checks them. Formats: the
// research note research/10-european-cups.md. (P) published, (E) our estimate.

const shuffled = (rnd, xs) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** The league phases (P, UEFA's 2024-27 format): 36 clubs in pots of equal size. The Champions League and the Europa
 * League draw two opponents from each of 4 pots, one at home and one away (8 matches); the Conference League one from
 * each of 6 pots, 3 at home (6 matches). 1st-8th go to the round of 16, 9th-24th to the knockout play-offs, 25th-36th
 * are out. */
export const COMPS = {
  ucl: { name: 'Champions League', pots: 4, per: 2, days: 8 },
  uel: { name: 'Europa League', pots: 4, per: 2, days: 8 },
  uecl: { name: 'Conference League', pots: 6, per: 1, days: 6 },
};

// ---------- the draw ----------
/** The league-phase draw. clubs: [{ name, assoc }] in pot order (pot 1 first). No opponent from a club's own
 * association and at most `maxAssoc` from any other (P). per 2: each club hosts one club of every pot and visits
 * another; per 1: one opponent from every pot, then the venues (orient). Each
 * club's places to fill (a pot, and with per 2 a venue) are filled most-constrained first, by backtracking, started
 * again from scratch after `limit` steps. Returns [[home, away], ...] as indices into clubs, or null. */
export function drawLeague(rnd, clubs, opt = {}) {
  // A field can have no draw within the cap: an association's m clubs each meet `per` clubs of a pot holding k of
  // them, all from its other P - k clubs, so per * m <= cap * (P - k) (UEFA's 2025/26 field: England's 6 with 3 in
  // pot 1, 12 <= 12). A career's later fields can break it (four English clubs in pot 1): the cap is raised then,
  // to the least that passes, and once more if the search still fails (E). The cap used is fx.cap.
  const pots = opt.pots ?? 4, per = opt.per ?? 2, P = clubs.length / pots, m = {};
  for (const c of clubs) m[c.assoc] = (m[c.assoc] ?? 0) + 1;
  let cap = opt.maxAssoc ?? 2;
  for (let q = 0; q < pots; q++) {
    const k = {};
    for (const c of clubs.slice(q * P, (q + 1) * P)) k[c.assoc] = (k[c.assoc] ?? 0) + 1;
    for (const a in k) if (k[a] < P) cap = Math.max(cap, Math.ceil((per * m[a]) / (P - k[a])));
  }
  for (const c of [cap, cap + 1]) {
    const fx = drawOnce(rnd, clubs, { ...opt, maxAssoc: c });
    if (fx) return Object.assign(fx, { cap: c });
  }
  return null;
}
function drawOnce(rnd, clubs, { pots = 4, per = 2, maxAssoc = 2, tries = 30, limit = 1000 } = {}) {
  const n = clubs.length, size = n / pots, potOf = (i) => Math.floor(i / size), ids = [...Array(n).keys()];
  const slots = per === 2 ? [...Array(pots).keys()].flatMap((q) => [`${q}h`, `${q}a`]) : [...Array(pots).keys()].map((q) => `${q}`);
  for (let t = 0; t < tries; t++) {
    const opp = clubs.map(() => new Set()), cnt = clubs.map(() => new Map()), need = ids.map(() => new Set(slots)), fx = [];
    const ok = (a, b) => a !== b && clubs[a].assoc !== clubs[b].assoc && !opp[a].has(b)
      && (cnt[a].get(clubs[b].assoc) ?? 0) < maxAssoc && (cnt[b].get(clubs[a].assoc) ?? 0) < maxAssoc;
    const link = (a, b, k) => {
      for (const [x, y] of [[a, b], [b, a]]) {
        if (k > 0) opp[x].add(y); else opp[x].delete(y);
        cnt[x].set(clubs[y].assoc, (cnt[x].get(clubs[y].assoc) ?? 0) + k);
      }
    };
    // what fills club x's place `sl`: [club y, x's place, y's place, home club]
    const fills = (x, sl) => {
      const q = Number(per === 2 ? sl.slice(0, -1) : sl), p = potOf(x), out = [];
      const v = per === 2 ? sl.at(-1) : '', mine = per === 2 ? `${q}${v}` : `${q}`, theirs = per === 2 ? `${p}${v === 'h' ? 'a' : 'h'}` : `${p}`;
      for (let y = q * size; y < (q + 1) * size; y++) if (need[y].has(theirs) && ok(x, y)) out.push([y, mine, theirs, v === 'a' ? y : x]);
      return out;
    };
    let steps = 0;
    const go = () => {
      if (++steps > limit) return false;
      let best = null;
      scan: for (const x of ids) for (const sl of need[x]) {
        const c = fills(x, sl);
        if (!best || c.length < best.c.length) { best = { x, c }; if (c.length < 2) break scan; }
      }
      if (!best) return true;
      if (!best.c.length) return false;
      const x = best.x;
      for (const [y, mine, theirs, home] of shuffled(rnd, best.c)) {
        need[x].delete(mine); need[y].delete(theirs); link(x, y, 1); fx.push(home === x ? [x, y] : [y, x]);
        if (go()) return true;
        need[x].add(mine); need[y].add(theirs); link(x, y, -1); fx.pop();
      }
      return false;
    };
    if (go()) return per === 2 ? fx : orient(rnd, n, fx, (i) => Math.floor(potOf(i) / 2));
  }
  return null;
}
/** Venues for the Conference League's draw (P: "pots 1 and 2, pots 3 and 4, and pots 5 and 6 are paired and each team
 * is drawn to play one opponent from each pairing of pots at home and the other away"). A club meets two clubs of each
 * pair of pots, so the matches between two pairs (or inside one) close into cycles; walking each cycle one way and
 * giving each match to the club the walk leaves from puts every club at home once and away once against each pair. */
function orient(rnd, n, edges, group) {
  const by = new Map(), out = [];
  edges.forEach(([a, b], k) => { const g = [group(a), group(b)].sort().join(); if (!by.has(g)) by.set(g, []); by.get(g).push(k); });
  for (const ks of by.values()) {
    const adj = new Map(), used = new Set();
    for (const k of ks) for (const v of edges[k]) { if (!adj.has(v)) adj.set(v, []); adj.get(v).push(k); }
    for (const k0 of shuffled(rnd, ks)) {
      if (used.has(k0)) continue;
      let v = rnd() < 0.5 ? edges[k0][0] : edges[k0][1], k = k0;
      while (!used.has(k)) {
        used.add(k);
        const w = edges[k][0] === v ? edges[k][1] : edges[k][0];
        out.push([v, w]);
        v = w;
        k = adj.get(v).find((x) => !used.has(x)) ?? k;
      }
    }
  }
  return out;
}

// ---------- the matchdays ----------
/** Which matchday each match of a league phase is on (E: UEFA's scheduling principles, to be checked in the research
 * note): every club plays once on each matchday and once at home and once away in each pair of matchdays (1st-2nd,
 * 3rd-4th ...), so no club plays three home or three away matches in a row and each plays one of each in the first
 * two and in the last two. fx: [[home, away], ...] over n clubs, each at home in half its `days` matches.
 * A pair's matches have every club hosting once and visiting once, so they close into cycles (A hosts B, B hosts C
 * ... back to A); a cycle of even length splits into the pair's two days by taking every other match. So: split the
 * matches into such pairs (a perfect matching of hosts to visitors at a time), then swap matches between two pairs,
 * along the paths that keep both pairs whole, until no pair holds a cycle of odd length. Returns the matchday index
 * of each match, or null. */
export function matchdays(rnd, n, fx, days, tries = 20) {
  const pairs = days / 2;
  for (let t = 0; t < tries; t++) {
    const left = new Set(fx.keys()), F = [];
    for (let p = 0; p < pairs; p++) {
      const got = hosts(rnd, n, fx, [...left], n);
      if (!got) break;
      for (const k of got) left.delete(k);
      F.push(got);
    }
    if (F.length < pairs || !evenUp(rnd, n, fx, F)) continue;
    const md = new Array(fx.length).fill(-1);
    shuffled(rnd, F).forEach((ks, p) => {
      const at = new Array(n);
      for (const k of ks) at[fx[k][0]] = k;
      const seen = new Array(n).fill(false);
      for (let s0 = 0; s0 < n; s0++) {
        if (seen[s0]) continue;
        let v = s0, j = rnd() < 0.5 ? 0 : 1;
        do { seen[v] = true; const k = at[v]; md[k] = 2 * p + j; j ^= 1; v = fx[k][1]; } while (v !== s0);
      }
    });
    return md;
  }
  return null;
}
/** Every host of the matches ks with a different visitor, `need` hosts in all (augmenting paths), or null. */
function hosts(rnd, n, fx, ks, need) {
  const of = new Map(), match = new Map();
  for (const k of shuffled(rnd, ks)) { const h = fx[k][0]; if (!of.has(h)) of.set(h, []); of.get(h).push(k); }
  if (of.size !== need) return null;
  const tryHost = (h, seen) => {
    for (const k of of.get(h)) {
      const v = fx[k][1];
      if (seen.has(v)) continue;
      seen.add(v);
      if (!match.has(v) || tryHost(fx[match.get(v)][0], seen)) { match.set(v, k); return true; }
    }
    return false;
  };
  for (const h of shuffled(rnd, [...of.keys()])) if (!tryHost(h, new Set())) return null;
  return [...match.values()];
}
/** How many cycles of odd length the pair's matches ks close into. */
function oddCycles(n, fx, ks) {
  const next = new Array(n).fill(-1), seen = new Array(n).fill(false);
  for (const k of ks) next[fx[k][0]] = fx[k][1];
  let odd = 0;
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    let v = s, len = 0;
    do { seen[v] = true; v = next[v]; len++; } while (v !== s);
    odd += len % 2;
  }
  return odd;
}
/** Swaps matches between two pairs until no pair has a cycle of odd length. Taking a match of pair i that a club
 * hosts and the match of pair j its visitor visits in, then that one's host's match in pair i ... closes a path whose
 * matches can trade pairs with both still whole. A trade is kept when it adds no odd cycle. F is changed in place;
 * returns whether it got there. */
function evenUp(rnd, n, fx, F, steps = 3000) {
  const odd = F.map((ks) => oddCycles(n, fx, ks));
  for (let it = 0; it < steps; it++) {
    if (odd.every((x) => x === 0)) return true;
    const bad = odd.flatMap((x, i) => (x ? [i] : [])), i = bad[Math.floor(rnd() * bad.length)];
    let j = Math.floor(rnd() * (F.length - 1));
    if (j >= i) j++;
    const hostI = new Map(F[i].map((k) => [fx[k][0], k])), visJ = new Map(F[j].map((k) => [fx[k][1], k]));
    // one path through a random host
    const h0 = fx[F[i][Math.floor(rnd() * F[i].length)]][0], fromI = [], fromJ = [];
    let h = h0;
    do { const ki = hostI.get(h), kj = visJ.get(fx[ki][1]); fromI.push(ki); fromJ.push(kj); h = fx[kj][0]; } while (h !== h0);
    const si = new Set(fromI), sj = new Set(fromJ);
    const Ii = [...F[i].filter((k) => !si.has(k)), ...fromJ], Jj = [...F[j].filter((k) => !sj.has(k)), ...fromI];
    const oi = oddCycles(n, fx, Ii), oj = oddCycles(n, fx, Jj);
    if (oi + oj <= odd[i] + odd[j] || rnd() < 0.02) { F[i] = Ii; F[j] = Jj; odd[i] = oi; odd[j] = oj; }
  }
  return odd.every((x) => x === 0);
}

// ---------- the table ----------
/** The league-phase table (P, UEFA's league-phase tie-breakers): points, goal difference, goals, away goals, wins, away
 * wins, then the opponents' points, goal difference and goals together; disciplinary points are not kept, so the club
 * coefficient (coef) comes next, then the name. results: [{ h, a, s: [home goals, away goals] }] by name. */
export function phaseTable(names, results, coef = {}) {
  const rows = new Map(names.map((club) => [club, { club, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, agf: 0, aw: 0, opp: [] }]));
  for (const f of results) {
    if (!f.s) continue;
    const [x, y] = f.s, H = rows.get(f.h), A = rows.get(f.a);
    if (!H || !A) continue;
    H.gf += x; H.ga += y; A.gf += y; A.ga += x; A.agf += y;
    H.opp.push(f.a); A.opp.push(f.h);
    for (const [row, o] of [[H, Math.sign(x - y)], [A, Math.sign(y - x)]]) {
      row.p++;
      row[o > 0 ? 'w' : o ? 'l' : 'd']++;
      row.pts += o > 0 ? 3 : o ? 0 : 1;
    }
    if (y > x) A.aw++;
  }
  const R = [...rows.values()];
  for (const r of R) {
    const os = r.opp.map((o) => rows.get(o));
    Object.assign(r, { op: os.reduce((s, o) => s + o.pts, 0), ogd: os.reduce((s, o) => s + o.gf - o.ga, 0), ogf: os.reduce((s, o) => s + o.gf, 0) });
  }
  return R.sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || b.agf - a.agf || b.w - a.w || b.aw - a.aw
    || b.op - a.op || b.ogd - a.ogd || b.ogf - a.ogf || (coef[b.club] ?? 0) - (coef[a.club] ?? 0) || a.club.localeCompare(b.club))
    .map(({ opp, ...r }) => r);
}

// ---------- the knockouts ----------
/** The knockout play-offs (P): the clubs 9th-16th, at home in the second leg, against those 17th-24th: 9th and 10th
 * against 23rd and 24th, 11th and 12th against 21st and 22nd, 13th and 14th against 19th and 20th, 15th and 16th against
 * 17th and 18th, drawn inside each pair. ranked: the club names in table order. Returns [{ hi, lo, band }], band 0 for
 * the 9th-10th ties to 3 for the 15th-16th. */
export function playoffTies(rnd, ranked) {
  const out = [];
  for (let b = 0; b < 4; b++) {
    const lo = shuffled(rnd, [ranked[22 - 2 * b], ranked[23 - 2 * b]]);
    out.push({ hi: ranked[8 + 2 * b], lo: lo[0], band: b }, { hi: ranked[9 + 2 * b], lo: lo[1], band: b });
  }
  return out;
}
/** The round of 16 (P): 1st and 2nd against the winners of the 15th-16th band's play-offs, 3rd and 4th the 13th-14th
 * band's, 5th and 6th the 11th-12th's, 7th and 8th the 9th-10th's, drawn inside each pair; the top-eight club at home in
 * the second leg. won: [{ club, band }] the play-off winners. Returns [{ hi, lo, seed }], seed the hi club's place. */
export function r16Ties(rnd, ranked, won) {
  const out = [];
  for (let b = 0; b < 4; b++) {
    const w = shuffled(rnd, won.filter((x) => x.band === 3 - b).map((x) => x.club));
    out.push({ hi: ranked[2 * b], lo: w[0], seed: 2 * b + 1 }, { hi: ranked[2 * b + 1], lo: w[1], seed: 2 * b + 2 });
  }
  return out;
}
/** The bracket from the round of 16 to the final (P, the regulations' Annex B as research/10 1.4 has it): each pair of
 * seeds (1st-2nd, 3rd-4th, 5th-6th, 7th-8th) is drawn into the two halves, one each; in a half the 1st-2nd's tie meets
 * the 7th-8th's in the quarter-final and the 3rd-4th's the 5th-6th's, so the 1st and the 2nd can meet only in the
 * final. Returns the 8 ties in bracket order, each with its seed position pos: 'A' (1st-2nd), 'B', 'C', 'D' (7th-8th);
 * the quarter-finals pair neighbours (0 with 1 ...), the semi-finals the quarter-finals' winners the same way. A tie's
 * winner keeps the better position of the two sides, and the side holding the better one hosts the second leg (P:
 * "the team that eliminates them takes over their seeding position"). */
export function bracketOf(rnd, ties) {
  const s = (k) => ties.find((t) => t.seed === k), half = [[], []];
  for (const [x, y] of [[1, 2], [7, 8], [3, 4], [5, 6]]) {
    const [a, b] = rnd() < 0.5 ? [x, y] : [y, x], pos = 'A_B_C_D'[x - 1];
    half[0].push({ ...s(a), pos }); half[1].push({ ...s(b), pos });
  }
  return [...half[0], ...half[1]];
}
