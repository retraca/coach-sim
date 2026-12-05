// The player pack: encrypted at rest, opened with the key in the link (#k=...), kept on this device.
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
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
    byId: new Map(players.map((p) => [p.id, p])), club: new Map(clubs.map((c) => [c.name, c])), starts, cups: raw.cups ?? null };
  if (raw.cups) cupClubs(D);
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
      // the squad lists give a shirt number as text ("1"); the engine reads a number
      for (const [pn, no, nat, pos] of rows) {
        const L = byLine[pos] ?? byLine.MF, tp = L[h32(`${name}:${pn}`) % L.length];
        club.squad.push({ id: ++id, name: pn, club: name, league: null, role: tp.role, level: tp.level, foot: null, age: null, nat, shirt: Number(no) > 0 ? Number(no) : null, min: 0, pos: tp.pos, a: tp.a,
          height: tp.height, tend: null, weight: 0, until: null, last: null, est: true, key: plain(`${pn} ${name}`), line: pos, j0: 999 });
      }
      // the eleven: a keeper, four defenders, four midfielders and two forwards, in the order the page lists them
      const pick = (line, n) => club.squad.filter((p) => p.line === line).slice(0, n);
      let xi = [...pick('GK', 1), ...pick('DF', 4), ...pick('MF', 4), ...pick('FW', 2)];
      for (const p of club.squad) if (xi.length < 11 && !xi.includes(p)) xi.push(p);
      xi = xi.slice(0, 11);
      // scale the whole squad so the eleven stands TIER_GAP below the league's usual eleven
      const k = (mu - TIER_GAP[t] * sd) / (mean(xi.map((p) => p.level)) || 1);
      for (const p of club.squad) { p.level *= k; p.a = p.a.map((x) => Math.min(0.99, Math.max(0.02, x * k))); D.byId.set(p.id, p); }
      club.xi = xi.map((p) => p.id);
      D.club.set(name, club);
    }
  }
}
