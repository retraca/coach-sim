// ---------- the club cups outside Europe (v1.1 row 12): the 2027 Libertadores and Sudamericana, the 2027 CONCACAF
// Champions Cup and Leagues Cup, the 2026/27 AFC Champions League Elite and Two (build.py's `cc`,
// tools/players/cc_clubs.py) ----------
/** The clubs from outside our leagues are estimated sides made as the European ones are (data.js euroClubs): real names,
 * shirts, nationalities and lines from the Wikipedia squad list; each man copies one of the same line from the three
 * pack clubs whose usual eleven stands nearest the side's target level, and the squad is scaled so its eleven's mean
 * level is the target. A side's strength `str` is on Europe's Club Elo scale with its confederation's offset folded in
 * (fit.note), so its target is a + b * estElo(fit, conf, str). Ids start at 9,800,000, above the European sides'
 * (9,500,000 on) and the second tiers' made men (data.js TIER_ID0, 9,700,000 on). Sets D.cc (null in an older pack). */
export const CC_ID0 = 9800000;
const CONF = { CONMEBOL: ['lib', 'sud'], CONCACAF: ['ccc', 'lc'], AFC: ['acle', 'acl2'] };
const plain = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const lineOf = (role) => (role === 'GK' ? 'GK' : /CB|B$|WB/.test(role) ? 'DF' : /ST|W$|F$|CF/.test(role) ? 'FW' : 'MF');
const h32 = (s) => { let x = 2166136261; for (const ch of String(s)) x = Math.imul(x ^ ch.charCodeAt(0), 16777619); return x >>> 0; };
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);

/** A side's confederation (CONMEBOL, CONCACAF or AFC) from the competitions it plays in. */
export function confOf(cc, name) {
  for (const [conf, ks] of Object.entries(CONF)) if (ks.some((k) => cc.comps[k]?.clubs.some((c) => c.name === name))) return conf;
  return null;
}

/** A club's strength on the cups' scale (fit.note): (eleven mean level - a) / b + off[league] for a pack club, the
 * stored str for an estimated side. */
export function ccStr(D, club) {
  const f = D.cc.fit;
  if (club.cc && club.est) return club.str;
  return (mean(club.xi.map((i) => D.byId.get(i)?.level ?? 0)) - f.a) / f.b + (f.off[club.league] ?? 0);
}

/** The Elo an estimated side's eleven stands at: its str less its confederation's reference offset. */
export const estElo = (f, cf, str) => str - f.offRef[cf];

export function ccClubs(D, cc) {
  D.cc = cc ?? null;
  if (!cc) return;
  const { a, b } = cc.fit;
  const level = (c) => mean(c.xi.map((i) => D.byId.get(i)?.level ?? 0));
  const ours = D.clubs.map((c) => [c, level(c)]);
  let id = CC_ID0;
  for (const [name, assoc, str, rows] of cc.est) {
    if (D.club.has(name)) continue;  // a name clash (cccheck fails on it)
    const target = a + b * estElo(cc.fit, confOf(cc, name), str);
    const near = [...ours].sort((x, y) => Math.abs(x[1] - target) - Math.abs(y[1] - target)).slice(0, 3).flatMap(([c]) => c.squad);
    const byLine = {};
    for (const p of near) (byLine[lineOf(p.role)] ??= []).push(p);
    const club = { name, league: null, cc: assoc, est: true, str, target, formation: '4-4-2', xi: [], squad: [] };
    id = estSide(D, club, rows, byLine, target, id);
  }
}

/** data.js estSide (not exported there), the same steps: each man copies a man of the same line picked by a hash of the
 * names, the stronger copies go to the men the page lists first, and the squad is scaled so its eleven (GK, 4 DF, 4 MF,
 * 2 FW in page order) has mean level `target`. */
function estSide(D, club, rows, byLine, target, id) {
  const name = club.name;
  const tps = rows.map(([pn, , , pos]) => { const L = byLine[pos] ?? byLine.MF; return L[h32(`${name}:${pn}`) % L.length]; });
  for (const line of new Set(rows.map((r) => r[3]))) {
    const at = rows.flatMap((r, i) => (r[3] === line ? [i] : [])), best = at.map((i) => tps[i]).sort((x, y) => y.level - x.level);
    at.forEach((i, k) => { tps[i] = best[k]; });
  }
  for (const [i, [pn, no, nat, pos]] of rows.entries()) {
    const tp = tps[i];
    club.squad.push({ id: ++id, name: pn, club: name, league: null, role: tp.role, level: tp.level, foot: null, age: null, nat, shirt: Number(no) > 0 ? Number(no) : null, min: 0, pos: tp.pos, a: tp.a,
      height: tp.height, tend: null, weight: 0, until: null, last: null, est: true, key: plain(`${pn} ${name}`), line: pos, j0: 999 });
  }
  const pick = (line, n) => club.squad.filter((p) => p.line === line).slice(0, n);
  let xi = [...pick('GK', 1), ...pick('DF', 4), ...pick('MF', 4), ...pick('FW', 2)];
  for (const p of club.squad) if (xi.length < 11 && !xi.includes(p)) xi.push(p);
  xi = xi.slice(0, 11);
  const k = target / (mean(xi.map((p) => p.level)) || 1);
  for (const p of club.squad) { p.level *= k; p.a = p.a.map((x) => Math.min(0.99, Math.max(0.02, x * k))); D.byId.set(p.id, p); }
  club.xi = xi.map((p) => p.id);
  D.club.set(name, club);
  return id;
}
