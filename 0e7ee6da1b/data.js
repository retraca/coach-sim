// The player pack: encrypted at rest, opened with the key in the link (#k=...), kept on this device.
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
import { ccClubs } from './ccdata.js';
export const plain = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

export class NeedKey extends Error {}

export async function loadPack() {
  const given = new URLSearchParams(location.hash.slice(1)).get('k');
  const key = given || localStorage.getItem('pack-key');
  if (!key) throw new NeedKey('this game opens from its full link');
  const buf = await (await fetch(new URL('pack.bin', import.meta.url))).arrayBuffer();
  let zipped;
  try {
    const k = await crypto.subtle.importKey('raw', b64(key), 'AES-GCM', false, ['decrypt']);
    zipped = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, k, buf.slice(12));
  } catch {
    throw new NeedKey('the link is incomplete or out of date');
  }
  localStorage.setItem('pack-key', key);
  const text = await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return index(JSON.parse(text));
}

export function index(raw) {
  const clubs = raw.clubs.map(([name, league, formation, xi]) => ({ name, league, formation, xi, squad: [] }));
  // until: the year of the June his contract runs to (Transfermarkt), null when unknown or in an older pack; last: his
  // league minutes in the last whole season (min is this season's while it runs), null in an older pack; value: his
  // Transfermarkt market value in euros, null when unknown or in an older pack
  const players = raw.players.map(([id, name, c, role, level, foot, age, nat, shirt, min, pos, a, height, tend, weight, until = null, last = null, value = null, lvEst = 0]) => {
    const p = { id, name, club: clubs[c].name, league: clubs[c].league, role, level: level / 1000, foot, age, nat, shirt, min, pos, a: a.map((x) => x / 1000), height, tend, weight, until, last, value, lvEst: Boolean(lvEst) };
    p.key = plain(`${name} ${p.club}`);
    clubs[c].squad.push(p);
    return p;
  });
  // starts together in 2025/26 (decision 8, club element 4: [i, j, starts] over squad indices, 2+ starts); element 5
  // lists the men with no 2025/26 league start in the lineups, whose pairs are unknown rather than new
  const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const together = new Map();
  const unk = new Set();
  raw.clubs.forEach(([, , , , pairs = [], none = []], c) => {
    const sq = clubs[c].squad;
    for (let k = 0; k + 2 < pairs.length; k += 3) together.set(key(sq[pairs[k]].id, sq[pairs[k + 1]].id), pairs[k + 2]);
    for (const i of none) unk.add(sq[i].id);
  });
  // null when nobody can tell: another club, or a man with no league start in the lineups
  const starts = (a, b) =>
    a.club !== b.club || unk.has(a.id) || unk.has(b.id) ? null : together.get(key(a.id, b.id)) || 0;
  const D = { leagues: raw.leagues, lgname: (lg) => raw.lgname?.[lg] || lg, attrs: raw.attrs, clubs, players, formations: raw.formations, fit: raw.fit, built: raw.built,
    byId: new Map(players.map((p) => [p.id, p])), club: new Map(clubs.map((c) => [c.name, c])), starts, cups: raw.cups ?? null,
    // the 2026/27 UEFA club competitions (v1.1 row 7; build.py's `europe`), null in an older pack
    europe: raw.europe ?? null };
  if (raw.cups) cupClubs(D);
  if (raw.europe) euroClubs(D);
  D.tiers = raw.tiers ? tierClubs(D, raw.tiers) : null;
  ccClubs(D, raw.cc);  // the club cups outside Europe (v1.1 row 12, site/ccdata.js): D.cc, null in an older pack
  return D;
}

// ---------- the cups' lower-division clubs (career stage 3c) ----------
/** How far below its league's usual eleven a club of each lower tier stands, in the spread of the league's player
 * levels (F: the local Transfermarkt cup games give the top flight 75.0% wins against lower divisions over 3,694
 * matches, 78.1% at home and 73.5% away, P; these gaps give 75.1%, 78.7% and 73.6% over 3,213 of our cup games, 8
 * seasons in every league. Draws after extra time run higher, 9.6% against 6.2%, E. The step between tiers is ours, E). */
export const TIER_GAP = { 2: 1.9, 3: 2.5, 4: 3.0 };
const lineOf = (role) => (role === 'GK' ? 'GK' : /CB|B$|WB/.test(role) ? 'DF' : /ST|W$|F$|CF/.test(role) ? 'FW' : 'MF');
const h32 = (s) => { let x = 2166136261; for (const ch of String(s)) x = Math.imul(x ^ ch.charCodeAt(0), 16777619); return x >>> 0; };
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
/** A lower-division club's men: real names, shirt numbers, nationalities and lines from its Wikipedia squad list; their
 * abilities are an estimate (est): each copies a man of the same line from the three weakest clubs of the league,
 * scaled to the level its division gives (TIER_GAP). Nobody rates these men; the cards say so. */
function cupClubs(D) {
  let id = 9000000;
  for (const [lg, cup] of Object.entries(D.cups)) {
    const ours = D.clubs.filter((c) => c.league === lg);
    if (!ours.length) continue;
    const lv = ours.map((c) => c.xi.map((i) => D.byId.get(i)?.level ?? 0)), all = lv.flat(), mu = mean(all);
    const sd = Math.sqrt(mean(all.map((x) => (x - mu) ** 2))) || 1;
    const weak = ours.map((c, i) => [c, mean(lv[i])]).sort((a, b) => a[1] - b[1]).slice(0, 3).flatMap(([c]) => c.squad);
    const byLine = {};
    for (const p of weak) (byLine[lineOf(p.role)] ??= []).push(p);
    for (const [name, tier, rows] of cup.pool ?? []) {
      if (D.club.has(name)) continue;
      const t = Math.min(4, Math.max(2, tier ?? 3)), club = { name, league: null, cup: lg, tier: tier ?? null, est: true, formation: '4-4-2', xi: [], squad: [] };
      // scale the whole squad so the eleven stands TIER_GAP below the league's usual eleven
      id = estSide(D, club, rows, byLine, mu - TIER_GAP[t] * sd, id);
    }
  }
}

/** An estimated side's men from its squad rows [name, shirt, nationality, GK/DF/MF/FW]: each copies a man of the same
 * line from byLine (picked by a hash of the names), then the whole squad is scaled so its eleven's mean level is
 * `target`. Fills club.squad and club.xi, files the men in D.byId and the club in D.club; returns the last id used. */
function estSide(D, club, rows, byLine, target, id) {
  const name = club.name;
  // each man's copy by a hash of the names; within a line the stronger copies then go to the men the page lists first,
  // so the eleven picked below in that order is the squad's best, as a real eleven is (copies in page order left the
  // bench stronger than the eleven in 39% of the European sides and 46% of the cup sides; 0.7% of our league clubs)
  const tps = rows.map(([pn, , , pos]) => { const L = byLine[pos] ?? byLine.MF; return L[h32(`${name}:${pn}`) % L.length]; });
  for (const line of new Set(rows.map((r) => r[3]))) {
    const at = rows.flatMap((r, i) => (r[3] === line ? [i] : [])), best = at.map((i) => tps[i]).sort((x, y) => y.level - x.level);
    at.forEach((i, k) => { tps[i] = best[k]; });
  }
  // the squad lists give a shirt number as text ("1"); the engine reads a number
  for (const [i, [pn, no, nat, pos]] of rows.entries()) {
    const tp = tps[i];
    club.squad.push({ id: ++id, name: pn, club: name, league: null, role: tp.role, level: tp.level, foot: null, age: null, nat, shirt: Number(no) > 0 ? Number(no) : null, min: 0, pos: tp.pos, a: tp.a,
      height: tp.height, tend: null, weight: 0, until: null, last: null, est: true, key: plain(`${pn} ${name}`), line: pos, j0: 999 });
  }
  // the eleven: a keeper, four defenders, four midfielders and two forwards, in the order the page lists them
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

// ---------- each league's second tier (v1.1 row 9: research/12-second-tiers.md) ----------
/** The second tiers' clubs: real names and Wikipedia squads (tools/players/tier_squads.py), their men made as the cups'
 * clubs' are, at levels from the evidence. The tier's mean stands TIER_GAP[2] under its top flight's (the cups' 75%
 * top-flight wins, above; on ClubElo the real second tiers' mean stands 106 to 242 below their top flight's, research
 * 12 section 8); its three best stand level with the top flight's bottom three (P: ClubElo, the second tier's best
 * 1,629 to 1,726 against the bottom three's 1,584 to 1,695 in the big five). Between those two, a club's place comes
 * from its points a match in the evidence table (this season so far, or last season's for the calendar leagues),
 * shrunk towards the usual 1.35 by six matches (E), as normal scores of its rank (E); a club with no table row gets the
 * tier's middle (E). A club the cups already made is scaled to its new level, same men; a club with no readable squad
 * gets made-up men (madeRows, below; `est` lists them). New men's ids start at 9,700,000.
 * Returns { [league]: { name, clubs, reserve: [names], lv: { club: level }, ev, pe, est } }. */
export const TIER_ID0 = 9700000;
/** A squad the game makes up for a club whose Wikipedia list could not be read (E): 24 men, 3 keepers, 8 defenders, 8
 * midfielders and 5 forwards, numbered 1 to 24, of the league's most common nationality, each name a first name and a
 * surname of two different men of that nationality (never a real man's full name). */
function madeRows(D, lg, club) {
  const men = D.players.filter((p) => p.league === lg && p.nat), n = {};
  for (const p of men) n[p.nat] = (n[p.nat] ?? 0) + 1;
  const nat = Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, two = D.players.filter((p) => p.nat === nat && p.name.split(' ').length === 2);
  const first = [...new Set(two.map((p) => p.name.split(' ')[0]))].sort(), last = [...new Set(two.map((p) => p.name.split(' ')[1]))].sort(), real = new Set(D.players.map((p) => p.name)), used = new Set();
  const lines = [...Array(3).fill('GK'), ...Array(8).fill('DF'), ...Array(8).fill('MF'), ...Array(5).fill('FW')];
  return lines.map((pos, i) => {
    let nm = '';
    for (let k = 0; !nm || real.has(nm) || used.has(nm); k++) nm = `${first[h32(`${club}:f:${i}:${k}`) % first.length]} ${last[h32(`${club}:l:${i}:${k}`) % last.length]}`;
    used.add(nm);
    return [nm, String(i + 1), nat, pos];
  });
}
const probit = (p) => { // Acklam's rational approximation, plenty for ranks
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771708, -13.28068155288572];
  const q = p - 0.5;
  if (Math.abs(q) > 0.425) { const r = Math.sqrt(-2 * Math.log(q < 0 ? p : 1 - p)), v = (2.938163982698783 + r * (4.374664141464968 + r * (-2.549732539343734 + r * (-2.400758277161838 + r * -7.784894002430293e-3)))) / (1 + r * (3.754408661907416 + r * (2.445134137142996 + r * (0.3224671290700398 + r * 7.784695709041462e-3)))); return q < 0 ? -v : v; }
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
};
function tierClubs(D, raw) {
  const out = {};
  let id = TIER_ID0;
  for (const [lg, t] of Object.entries(raw)) {
    const ours = D.clubs.filter((c) => c.league === lg);
    if (!ours.length) continue;
    const lv = ours.map((c) => c.xi.map((i) => D.byId.get(i)?.level ?? 0)), all = lv.flat(), mu = mean(all);
    const sd = Math.sqrt(mean(all.map((x) => (x - mu) ** 2))) || 1, cm = lv.map(mean).sort((a, b) => a - b), B3 = mean(cm.slice(0, 3));
    const weak = ours.map((c, i) => [c, mean(lv[i])]).sort((a, b) => a[1] - b[1]).slice(0, 3).flatMap(([c]) => c.squad);
    const byLine = {};
    for (const p of weak) (byLine[lineOf(p.role)] ??= []).push(p);
    const clubs = t.clubs.filter(([name]) => !D.club.get(name) || D.club.get(name).est);
    // the evidence's order: points a match shrunk by six matches of 1.35 (E)
    const ppg = (ev) => (ev ? (ev[1] + 1.35 * 6) / (ev[0] + 6) : null);
    const ranked = clubs.filter((x) => x[2]).sort((a, b) => ppg(b[2]) - ppg(a[2]) || b[2][2] - a[2][2]), n = ranked.length;
    const z = new Map(ranked.map((x, i) => [x[0], -probit((i + 0.5) / n)]));
    const M2 = mu - TIER_GAP[2] * sd, top = [...z.values()].sort((a, b) => b - a).slice(0, 3), k = top.length ? (B3 - M2) / (mean(top) || 1) : 0;
    const T = (out[lg] = { name: t.name, start: t.start ?? null, end: t.end ?? null, clubs: [], reserve: [], lv: {}, ev: {}, pe: {}, est: [] });
    for (const [name, reserve, ev, pe, rows] of clubs) {
      const target = M2 + k * (z.get(name) ?? 0);
      let club = D.club.get(name);
      if (club?.europe) { /* a European side keeps its Elo level */ } else if (club) {
        const f = target / (mean(club.xi.map((i) => D.byId.get(i)?.level ?? 0)) || 1);
        for (const p of club.squad) { p.level *= f; p.a = p.a.map((x) => Math.min(0.99, Math.max(0.02, x * f))); }
        club.tier = 2;
      } else {
        const made = !(rows?.length >= 14);
        club = { name, league: null, cup: lg, tier: 2, est: true, made, formation: '4-4-2', xi: [], squad: [] };
        id = estSide(D, club, made ? madeRows(D, lg, name) : rows, byLine, target, id);
        if (made) T.est.push(name);
      }
      T.clubs.push(name);
      if (reserve) T.reserve.push(name);
      T.lv[name] = club ? mean(club.xi.map((i) => D.byId.get(i)?.level ?? 0)) : target;
      T.ev[name] = ev;
      T.pe[name] = pe;
    }
  }
  return out;
}

// ---------- the European cups' clubs from outside our leagues (v1.1 row 7) ----------
/** The European sides from associations outside our leagues (and Torreense, from Portugal's second tier) as the cups'
 * lower-division clubs are made: real names, shirts, nationalities and lines from the Wikipedia squad list
 * (tools/players/euro_clubs.py); each man copies one of the same line from the three pack clubs whose usual eleven
 * stands nearest the side's target level, and the squad is scaled so its eleven's mean level is the Club Elo line's
 * (fit: usual-eleven mean level = a + b * Elo over the in-pack clubs in the three competitions). Their ids start at
 * 9,500,000, above the cups' (9,000,001 on, about 13,500 men). */
export const EURO_ID0 = 9500000;
function euroClubs(D) {
  const { a, b } = D.europe.fit;
  const level = (c) => mean(c.xi.map((i) => D.byId.get(i)?.level ?? 0));
  const ours = D.clubs.map((c) => [c, level(c)]);
  let id = EURO_ID0;
  for (const [name, assoc, elo, coef, rows] of D.europe.est) {
    if (D.club.has(name)) continue;  // a name clash (eucheck fails on it)
    const target = a + b * elo;
    const near = [...ours].sort((x, y) => Math.abs(x[1] - target) - Math.abs(y[1] - target)).slice(0, 3).flatMap(([c]) => c.squad);
    const byLine = {};
    for (const p of near) (byLine[lineOf(p.role)] ??= []).push(p);
    const club = { name, league: null, europe: assoc, est: true, elo, coef, target, formation: '4-4-2', xi: [], squad: [] };
    id = estSide(D, club, rows, byLine, target, id);
  }
}
