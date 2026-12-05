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
  const players = raw.players.map(([id, name, c, role, level, foot, age, nat, shirt, min, pos, a, height, tend, weight, until = null, last = null, value = null]) => {
    const p = { id, name, club: clubs[c].name, league: clubs[c].league, role, level: level / 1000, foot, age, nat, shirt, min, pos, a: a.map((x) => x / 1000), height, tend, weight, until, last, value };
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
  return { leagues: raw.leagues, lgname: (lg) => raw.lgname?.[lg] || lg, attrs: raw.attrs, clubs, players, formations: raw.formations, fit: raw.fit, built: raw.built,
    byId: new Map(players.map((p) => [p.id, p])), club: new Map(clubs.map((c) => [c.name, c])), starts };
}
