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
  const players = raw.players.map(([id, name, c, role, level, foot, age, nat, shirt, min, pos, a, height]) => {
    const p = { id, name, club: clubs[c].name, league: clubs[c].league, role, level: level / 1000, foot, age, nat, shirt, min, pos, a: a.map((x) => x / 1000), height };
    p.key = plain(`${name} ${p.club}`);
    clubs[c].squad.push(p);
    return p;
  });
  return { leagues: raw.leagues, lgname: (lg) => raw.lgname?.[lg] || lg, attrs: raw.attrs, clubs, players, formations: raw.formations, fit: raw.fit, built: raw.built,
    byId: new Map(players.map((p) => [p.id, p])), club: new Map(clubs.map((c) => [c.name, c])) };
}
