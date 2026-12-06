// International duty (v1.1 row 8): who each nation calls in a FIFA window, what the men do there, when they come back
// and how far they flew; the summer 2027 tournaments (the Gold Cup and the Africa Cup of Nations). Plain data and pure
// functions: career.js builds the pools from the men at the game's clubs and plays the days. Rules and sources:
// projects/coach-sim/research/11-international-breaks.md (sections 0, 3, 5, 6, 8; P published, E ours) and its dates
// ~/coach-sim-work/s4int/research/int-2026-27.json.
import { dayOf, parts, windowsOf } from './season.js';

/** Each nation the pack's men come from: name, confederation, and its capital's UTC offset in standard time (E: the
 * capital's zone, summer time left out; the United States and Canada on Eastern, Brazil on Brasília, Russia on
 * Moscow, Australia on Sydney, Mexico on Mexico City; a national team plays most of its matches at home). Martinique,
 * Guadeloupe and French Guiana play in CONCACAF but are not FIFA members; Greenland belongs to no confederation. */
export const NATIONS = {
  ALB: ['Albania', 'UEFA', 1], ALG: ['Algeria', 'CAF', 1], ANG: ['Angola', 'CAF', 1], ARG: ['Argentina', 'CONMEBOL', -3], ARM: ['Armenia', 'UEFA', 4],
  AUS: ['Australia', 'AFC', 10], AUT: ['Austria', 'UEFA', 1], AZE: ['Azerbaijan', 'UEFA', 4], BDI: ['Burundi', 'CAF', 2], BEL: ['Belgium', 'UEFA', 1],
  BEN: ['Benin', 'CAF', 1], BFA: ['Burkina Faso', 'CAF', 0], BIH: ['Bosnia and Herzegovina', 'UEFA', 1], BLR: ['Belarus', 'UEFA', 3], BOL: ['Bolivia', 'CONMEBOL', -4],
  BRA: ['Brazil', 'CONMEBOL', -3], BUL: ['Bulgaria', 'UEFA', 2], CAN: ['Canada', 'CONCACAF', -5], CGO: ['Congo', 'CAF', 1], CHA: ['Chad', 'CAF', 1],
  CHI: ['Chile', 'CONMEBOL', -4], CHN: ['China', 'AFC', 8], CIV: ['Ivory Coast', 'CAF', 0], CMR: ['Cameroon', 'CAF', 1], COD: ['DR Congo', 'CAF', 1],
  COL: ['Colombia', 'CONMEBOL', -5], COM: ['Comoros', 'CAF', 3], CPV: ['Cape Verde', 'CAF', -1], CRC: ['Costa Rica', 'CONCACAF', -6], CRO: ['Croatia', 'UEFA', 1],
  CTA: ['Central African Republic', 'CAF', 1], CUW: ['Curaçao', 'CONCACAF', -4], CYP: ['Cyprus', 'UEFA', 2], CZE: ['Czechia', 'UEFA', 1], DEN: ['Denmark', 'UEFA', 1],
  DOM: ['Dominican Republic', 'CONCACAF', -4], ECU: ['Ecuador', 'CONMEBOL', -5], EGY: ['Egypt', 'CAF', 2], ENG: ['England', 'UEFA', 0], EQG: ['Equatorial Guinea', 'CAF', 1],
  ERI: ['Eritrea', 'CAF', 3], ESP: ['Spain', 'UEFA', 1], EST: ['Estonia', 'UEFA', 2], FIJ: ['Fiji', 'OFC', 12], FIN: ['Finland', 'UEFA', 2],
  FRA: ['France', 'UEFA', 1], FRO: ['Faroe Islands', 'UEFA', 0], GAB: ['Gabon', 'CAF', 1], GAM: ['Gambia', 'CAF', 0], GEO: ['Georgia', 'UEFA', 4],
  GER: ['Germany', 'UEFA', 1], GHA: ['Ghana', 'CAF', 0], GLP: ['Guadeloupe', 'CONCACAF', -4], GNB: ['Guinea-Bissau', 'CAF', 0], GRE: ['Greece', 'UEFA', 2],
  GRL: ['Greenland', null, -2], GRN: ['Grenada', 'CONCACAF', -4], GUA: ['Guatemala', 'CONCACAF', -6], GUF: ['French Guiana', 'CONCACAF', -3], GUI: ['Guinea', 'CAF', 0],
  GUY: ['Guyana', 'CONCACAF', -4], HAI: ['Haiti', 'CONCACAF', -5], HON: ['Honduras', 'CONCACAF', -6], HUN: ['Hungary', 'UEFA', 1], IDN: ['Indonesia', 'AFC', 7],
  IRL: ['Ireland', 'UEFA', 0], IRN: ['Iran', 'AFC', 3.5], IRQ: ['Iraq', 'AFC', 3], ISL: ['Iceland', 'UEFA', 0], ISR: ['Israel', 'UEFA', 2],
  ITA: ['Italy', 'UEFA', 1], JAM: ['Jamaica', 'CONCACAF', -5], JOR: ['Jordan', 'AFC', 3], JPN: ['Japan', 'AFC', 9], KAZ: ['Kazakhstan', 'UEFA', 5],
  KEN: ['Kenya', 'CAF', 3], KGZ: ['Kyrgyzstan', 'AFC', 6], KOR: ['South Korea', 'AFC', 9], KOS: ['Kosovo', 'UEFA', 1], KSA: ['Saudi Arabia', 'AFC', 3],
  LBN: ['Lebanon', 'AFC', 2], LBR: ['Liberia', 'CAF', 0], LBY: ['Libya', 'CAF', 2], LCA: ['St Lucia', 'CONCACAF', -4], LIE: ['Liechtenstein', 'UEFA', 1],
  LTU: ['Lithuania', 'UEFA', 2], LUX: ['Luxembourg', 'UEFA', 1], LVA: ['Latvia', 'UEFA', 2], MAD: ['Madagascar', 'CAF', 3], MAR: ['Morocco', 'CAF', 1],
  MAS: ['Malaysia', 'AFC', 8], MDA: ['Moldova', 'UEFA', 2], MEX: ['Mexico', 'CONCACAF', -6], MKD: ['North Macedonia', 'UEFA', 1], MLI: ['Mali', 'CAF', 0],
  MLT: ['Malta', 'UEFA', 1], MNE: ['Montenegro', 'UEFA', 1], MOZ: ['Mozambique', 'CAF', 2], MTN: ['Mauritania', 'CAF', 0], MTQ: ['Martinique', 'CONCACAF', -4],
  NCL: ['New Caledonia', 'OFC', 11], NED: ['Netherlands', 'UEFA', 1], NGA: ['Nigeria', 'CAF', 1], NIG: ['Niger', 'CAF', 1], NIR: ['Northern Ireland', 'UEFA', 0],
  NOR: ['Norway', 'UEFA', 1], NZL: ['New Zealand', 'OFC', 12], PAK: ['Pakistan', 'AFC', 5], PAN: ['Panama', 'CONCACAF', -5], PAR: ['Paraguay', 'CONMEBOL', -3],
  PER: ['Peru', 'CONMEBOL', -5], PHI: ['Philippines', 'AFC', 8], PLE: ['Palestine', 'AFC', 2], POL: ['Poland', 'UEFA', 1], POR: ['Portugal', 'UEFA', 0],
  PUR: ['Puerto Rico', 'CONCACAF', -4], QAT: ['Qatar', 'AFC', 3], ROU: ['Romania', 'UEFA', 2], RSA: ['South Africa', 'CAF', 2], RUS: ['Russia', 'UEFA', 3],
  RWA: ['Rwanda', 'CAF', 2], SCO: ['Scotland', 'UEFA', 0], SEN: ['Senegal', 'CAF', 0], SKN: ['St Kitts and Nevis', 'CONCACAF', -4], SLE: ['Sierra Leone', 'CAF', 0],
  SLV: ['El Salvador', 'CONCACAF', -6], SOM: ['Somalia', 'CAF', 3], SRB: ['Serbia', 'UEFA', 1], STP: ['São Tomé and Príncipe', 'CAF', 0], SUD: ['Sudan', 'CAF', 2],
  SUI: ['Switzerland', 'UEFA', 1], SUR: ['Suriname', 'CONCACAF', -3], SVK: ['Slovakia', 'UEFA', 1], SVN: ['Slovenia', 'UEFA', 1], SWE: ['Sweden', 'UEFA', 1],
  SYR: ['Syria', 'AFC', 3], TAN: ['Tanzania', 'CAF', 3], THA: ['Thailand', 'AFC', 7], TJK: ['Tajikistan', 'AFC', 5], TKM: ['Turkmenistan', 'AFC', 5],
  TOG: ['Togo', 'CAF', 0], TRI: ['Trinidad and Tobago', 'CONCACAF', -4], TUN: ['Tunisia', 'CAF', 1], TUR: ['Türkiye', 'UEFA', 3], UAE: ['United Arab Emirates', 'AFC', 4],
  UGA: ['Uganda', 'CAF', 3], UKR: ['Ukraine', 'UEFA', 2], URU: ['Uruguay', 'CONMEBOL', -3], USA: ['United States', 'CONCACAF', -5], UZB: ['Uzbekistan', 'AFC', 5],
  VEN: ['Venezuela', 'CONMEBOL', -4], VIN: ['St Vincent and the Grenadines', 'CONCACAF', -4], WAL: ['Wales', 'UEFA', 0], YEM: ['Yemen', 'AFC', 3], ZAM: ['Zambia', 'CAF', 2],
  ZIM: ['Zimbabwe', 'CAF', 2],
};
/** The pack's other spellings of a nation (it mixes FIFA codes, other codes and names): 221 values, 11 men with none. */
const ALIAS = {
  JAP: 'JPN', NGR: 'NGA', SER: 'SRB', ROM: 'ROU', SLO: 'SVN', SPA: 'ESP', KVX: 'KOS', PRY: 'PAR', CUR: 'CUW', DRC: 'COD', CAF: 'CTA', CHL: 'CHI',
  SWI: 'SUI', CHE: 'SUI', DNK: 'DEN', CRI: 'CRC', COG: 'CGO', TTO: 'TRI', GMB: 'GAM', GIN: 'GUI', GBS: 'GNB', LIT: 'LTU',
  "COTE D'IVOIRE": 'CIV', 'BOSNIA & HERZEGOVINA': 'BIH', 'UNITED STATES': 'USA', 'SOUTH KOREA': 'KOR',
};
const BY_NAME = new Map(Object.entries(NATIONS).map(([k, [n]]) => [n.toUpperCase(), k]));
/** A man's nation as a code of NATIONS, or null. */
export function natOf(raw) {
  if (!raw) return null;
  const u = String(raw).trim().toUpperCase();
  return NATIONS[u] ? u : ALIAS[u] ?? BY_NAME.get(u) ?? null;
}
export const natName = (code) => NATIONS[code]?.[0] ?? code;

/** Each league's confederation and UTC offset in standard time (E: the zone most of its clubs play in; MLS on
 * Eastern, its clubs run from UTC-5 to UTC-8; Russia on Moscow; Brazil on Brasília). */
export const LEAGUE_TZ = {
  'Premier League': ['UEFA', 0], 'La Liga': ['UEFA', 1], 'Serie A': ['UEFA', 1], Bundesliga: ['UEFA', 1], 'Ligue 1': ['UEFA', 1], 'Pro League': ['UEFA', 1],
  'Primeira Liga': ['UEFA', 0], 'Brasileirão': ['CONMEBOL', -3], Eredivisie: ['UEFA', 1], 'Liga Profesional': ['CONMEBOL', -3], MLS: ['CONCACAF', -5],
  'Liga MX': ['CONCACAF', -6], 'J1 League': ['AFC', 9], HNL: ['UEFA', 1], Ekstraklasa: ['UEFA', 1], Superliga: ['UEFA', 1], Allsvenskan: ['UEFA', 1],
  'Süper Lig': ['UEFA', 3], 'Russian Premier League': ['UEFA', 3], 'Austrian Bundesliga': ['UEFA', 1], 'Swiss Super League': ['UEFA', 1], Eliteserien: ['UEFA', 1],
  'Czech First League': ['UEFA', 1], 'Saudi Pro League': ['AFC', 3], 'Super League Greece': ['UEFA', 2], 'Scottish Premiership': ['UEFA', 0],
};
/** Days of jet lag flying home from his nation to his club (P, research 6: the 2021 consensus statement, east 1 day a
 * zone, west half a day; under 3 zones it matters little, Fowler 2015). The zones are counted the short way round the
 * date line (New Zealand to the US east coast is 7 east, not 17 west), and a body clock pushed far east can reset the
 * other way, as a delay, whichever is quicker (E: past about 8 zones east, after Waterhouse 2007's antidromic
 * re-entrainment). east: the club lies east of the nation. */
export function jetLag(nat, league) {
  const a = NATIONS[nat]?.[2], b = LEAGUE_TZ[league]?.[1];
  if (a == null || b == null) return { days: 0, zones: 0, east: false };
  let z = b - a;
  if (z > 12) z -= 24; else if (z < -12) z += 24;
  const zones = Math.abs(z);
  return { days: zones < 3 ? 0 : z > 0 ? Math.min(zones, (24 - zones) / 2) : zones / 2, zones, east: z > 0 };
}
/** Same confederation as his club's league: back 24 hours after the Wednesday, else 48 (P, RSTP Annexe 1 art. 1). */
export const sameConf = (nat, league) => NATIONS[nat]?.[1] != null && NATIONS[nat][1] === LEAGUE_TZ[league]?.[0];

// ---------- the windows ----------
/** A window's matches, days after its Monday (E: Thursday, Sunday, Friday and Tuesday in the 16-day window, its last
 * match on the Tuesday as FIFA's calendar has it; Friday and Tuesday in a 9-day one; at least two full days between,
 * P). Up to 4 matches in September and October, 2 in the others (P). */
const GAMES = { 16: [3, 6, 11, 15], 9: [4, 8] };
/** The summer tournaments that release men in 2027 (P dates, research 3; E release on the window's Monday, 7 June).
 * The Asian Cup (from 23 December 2027) and the summer of 2028 (Euro, Copa América) are not played yet. */
export const TOURNEYS = [
  { key: 'gold', name: 'Gold Cup', conf: 'CONCACAF', from: dayOf(2027, 6, 7), start: dayOf(2027, 6, 17), end: dayOf(2027, 7, 11), n: 16, groups: 4,
    // E: the 2025 shape, four groups of four, top two to the quarter-finals; group days 17 June to 26 June
    md: [17, 21, 25], ko: [['quarter-finals', [[7, 3], [7, 4]]], ['semi-finals', [[7, 7]]], ['final', [[7, 11]]]] },
  { key: 'afcon', name: 'Africa Cup of Nations', conf: 'CAF', from: dayOf(2027, 6, 7), start: dayOf(2027, 6, 19), end: dayOf(2027, 7, 17), n: 24, groups: 6, hosts: ['KEN', 'UGA', 'TAN'],
    // E: the 2023 and 2025 shape, six groups of four, the top two and the four best thirds to a round of 16
    md: [19, 23, 27], ko: [['round of 16', [[7, 2], [7, 3], [7, 4], [7, 5]]], ['quarter-finals', [[7, 8], [7, 9]]], ['semi-finals', [[7, 13]]], ['final', [[7, 17]]]] },
];
/** The windows a day can see coming: [{id, a (the Monday), b (the last match day), games (match days), tour}], the
 * window of 7 June 2027 carrying the tournaments. */
export function windowsNear(day) {
  const y = parts(day).y;
  return [...windowsOf(y), ...windowsOf(y + 1)].map(([a, b]) => ({ id: a, a, b, games: (GAMES[b - a + 1] ?? GAMES[9]).map((k) => a + k), tour: TOURNEYS.some((t) => t.from === a) }));
}
/** Notice: the clubs hear 15 days before the Monday (P, RSTP Annexe 1). */
export const NOTICE = 15;
/** Back at the club: the Wednesday after the last match, plus a day in his confederation, two from another (P). */
export const backDay = (W, same) => W.b + 1 + (same ? 1 : 2);
/** After a tournament: about 21 days off after his team's last match, 28 after a semi-final or the final (E from
 * FIFA's 21-day off-season, P, and the 2026 World Cup returns, research 7). */
export const restAfter = (stage) => (stage === 'semi-finals' || stage === 'final' || stage === 'won' ? 28 : 21);

// ---------- who is called (research 5.3, E) ----------
export const GROUP = { GK: 'GK', RCB: 'DF', LCB: 'DF', RB: 'DF', LB: 'DF', DM: 'MF', LCM: 'MF', RCM: 'MF', RW: 'FW', LW: 'FW', ST: 'FW' };
/** 23 in a 2-match window, 25 in September and October, 26 at a tournament (P/E, research 5.1); 3 keepers, 8
 * defenders, 8 midfielders, the rest forwards (E). */
export const sizeOf = (W, tour) => (tour ? 26 : W.games.length > 2 ? 25 : 23);
const quotas = (n) => ({ GK: 3, DF: 8, MF: 8, FW: n - 19 });
/** A called man pulls out with this chance (P: Chelsea, 2 of 11 in September 2026, research 5.2). */
export const WITHDRAW = 0.15;
/** One nation's squad. men: its men at the game's clubs, best first ({id, g (GROUP), lv, out: injured on the call-up
 * day}); n the size; prev: the ids it named last time (a Set) or null; u(key) a die. Carries the squad over and swaps 2
 * to 4 men a window (research 5.3, E): first any member a man outside it now outranks, then the lowest members for the
 * best men outside (a coach looks at his fringe; the levels barely move in a season, so without this nobody would ever
 * be swapped). A man out leaves a place the best fit man takes. A nation with too few men fills up with men outside
 * the game, who touch no club here. Returns {named, went, pulled}: named, the squad it picks; pulled, those who
 * withdraw; went, who goes. A withdrawn man's replacement is a fringe man the game does not take from its clubs (E:
 * Chelsea's 2 withdrawals in September 2026 were not replaced from Chelsea, research 5.2; national squads fill their
 * fringe from divisions and leagues the game lacks). */
export function pickSquad(men, n, prev, u) {
  const q = quotas(n), by = {}, mem = {};
  for (const m of men) if (!m.out) (by[m.g] ??= []).push(m);
  for (const g of Object.keys(q)) {
    const list = by[g] ?? [], keep = prev ? list.filter((m) => prev.has(m.id)).slice(0, q[g]) : [];
    for (const m of list) { if (keep.length >= q[g]) break; if (!keep.includes(m)) keep.push(m); }
    mem[g] = keep;
  }
  if (prev && prev.size) {
    const pairs = [];
    for (const g of Object.keys(q)) {
      const inn = [...mem[g]].sort((a, b) => a.lv - b.lv), out = (by[g] ?? []).filter((m) => !mem[g].includes(m));
      for (let i = 0; i < Math.min(inn.length, out.length); i++) pairs.push([g, inn[i], out[i]]);
    }
    // the outranked first, then the closest calls
    pairs.sort((a, b) => (b[2].lv > b[1].lv) - (a[2].lv > a[1].lv) || (b[2].lv - b[1].lv) - (a[2].lv - a[1].lv));
    for (const [g, a, b] of pairs.slice(0, 2 + Math.floor(u('swap') * 3))) mem[g] = mem[g].map((m) => (m === a ? b : m));
  }
  const named = Object.values(mem).flat(), pulled = named.filter((m) => u(`pull:${m.id}`) < WITHDRAW), went = [];
  for (const g of Object.keys(q)) went.push(...mem[g].filter((m) => !pulled.includes(m)));
  return { named: named.map((m) => m.id), went: went.map((m) => m.id), pulled: pulled.map((m) => m.id) };
}
/** The under-21s: men aged 21 or under not going with the seniors, his nation's best 23 of them by the same groups
 * (research 5.3, E). Only UEFA's nations (E: the European Under-21 qualifiers fill every window; the other
 * confederations' age groups meet mostly at their own tournaments). */
export function pickU21(men, nat) {
  if (NATIONS[nat]?.[1] !== 'UEFA') return [];
  const q = quotas(23), out = [];
  for (const g of Object.keys(q)) out.push(...men.filter((m) => !m.out && m.g === g && m.age != null && m.age <= 21).slice(0, q[g]));
  return out.map((m) => m.id);
}
/** His minutes in one match (E, research 6): the eleven at the top of the squad (its best keeper and best ten outfield
 * men) play about 70% of a team's minutes, the rest share 30%. top: one of the eleven; k: the squad's size; u in [0,1). */
export function minutesIn(top, gk, k, u) {
  if (top) return gk ? (u < 0.7 ? 90 : 0) : u < 0.5 ? 90 : u < 0.8 ? 60 : 0; // 63 on average either way
  const r = (990 * 0.3) / Math.max(1, k - 11); // what each of the rest gets on average
  return gk ? (u < r / 90 / 4 ? 90 : 0) : u < r / 180 ? 90 : u < r / 180 + r / 60 ? 30 : 0; // a third keeper seldom plays (E)
}
/** The squad's eleven: its best keeper and best ten outfield men by level. */
export function topEleven(went, lvOf, gkOf) {
  const s = [...went].sort((a, b) => lvOf(b) - lvOf(a)), gk = s.find(gkOf);
  return new Set([gk, ...s.filter((id) => !gkOf(id)).slice(0, 10)].filter((x) => x != null));
}

// ---------- the tournaments ----------
/** A nation's strength: the mean level of its best eleven at the game's clubs, men outside the game at FILL (E: near
 * the pack's 30th percentile, .42; its median is .46). */
const FILL = 0.44;
export function strengthOf(lvs) {
  const top = [...lvs].sort((a, b) => b - a).slice(0, 11);
  while (top.length < 11) top.push(FILL);
  return top.reduce((s, x) => s + x, 0) / 11;
}
/** A match between two nations from their strengths (E: a draw in a quarter of group matches; .06 of level is about
 * three to one, so a strong side usually goes through). */
const winP = (a, b) => 1 / (1 + Math.exp(-(a - b) / 0.06));
/** Who plays the tournament T: the confederation's strongest nations by strengthOf, its hosts in any case (E: the
 * qualifiers are not played). str: {code: strength}. */
export function entrants(T, str) {
  const conf = Object.keys(str).filter((k) => NATIONS[k]?.[1] === T.conf).sort((a, b) => str[b] - str[a]);
  const hosts = (T.hosts ?? []).filter((k) => NATIONS[k]);
  return [...hosts, ...conf.filter((k) => !hosts.includes(k))].slice(0, T.n).sort((a, b) => str[b] - str[a]);
}
/** The tournament played out from strengths: {code: {stage reached ('group stage', ..., 'final', 'won'), days: his
 * team's match days}}. Groups by pots of strength (E), group days staggered by group, knockouts by a bracket of the
 * group order (E: not the real draw). u(key) a die. */
export function playTourney(T, teams, str, u) {
  const y = parts(T.start).y, G = T.groups, pots = [];
  for (let i = 0; i < teams.length; i += G) {
    const pot = teams.slice(i, i + G).map((k) => [u(`pot:${k}`), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k);
    pots.push(pot);
  }
  const groups = Array.from({ length: G }, (_, g) => pots.map((p) => p[g]).filter(Boolean)), out = {};
  const rows = groups.map((g, gi) => {
    const pts = Object.fromEntries(g.map((k) => [k, 0]));
    const md = T.md.map((d) => dayOf(y, 6, d + Math.floor(gi / 2)));
    // a group of four: 1v2 3v4, 1v3 2v4, 1v4 2v3
    [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]].forEach((pairs, r) => pairs.forEach(([i, j]) => {
      const a = g[i], b = g[j];
      if (!a || !b) return;
      for (const k of [a, b]) (out[k] ??= { stage: 'group stage', days: [] }).days.push(md[r]);
      const x = u(`g:${a}:${b}`), d = 0.25, p = winP(str[a], str[b]) * (1 - d);
      if (x < p) pts[a] += 3; else if (x < p + d) { pts[a]++; pts[b]++; } else pts[b] += 3;
    }));
    return g.map((k) => [k, pts[k] + str[k] * 0.01 + u(`tb:${k}`) * 0.001]).sort((a, b) => b[1] - a[1]);
  });
  const firsts = rows.map((r) => r[0]).filter(Boolean), seconds = rows.map((r) => r[1]).filter(Boolean), thirds = rows.map((r) => r[2]).filter(Boolean).sort((a, b) => b[1] - a[1]);
  // the knockout's last rounds as many as the teams fill (all of them with a full field; a pack with few nations in a
  // confederation starts later)
  const q = firsts.length + seconds.length + thirds.length, ko = T.ko.slice(Math.max(0, T.ko.length - Math.floor(Math.log2(Math.max(1, q)))));
  const go = [...firsts, ...seconds, ...thirds].slice(0, 2 ** ko.length).map(([k]) => k);
  // 1 v last, 2 v next to last ... laid out so the best two can only meet in the final
  const order = (m) => (m < 2 ? [0].slice(0, m) : m === 2 ? [0, 1] : order(m / 2).flatMap((s) => [s, m - 1 - s]));
  let alive = order(go.length).map((s) => go[s]);
  ko.forEach(([name, dates]) => {
    const next = [];
    for (let i = 0; i < alive.length; i += 2) {
      const a = alive[i], b = alive[i + 1], day = dayOf(y, ...dates[Math.floor((i / 2) * dates.length / (alive.length / 2))]);
      for (const k of [a, b]) { out[k].stage = name; out[k].days.push(day); }
      next.push(u(`k:${a}:${b}`) < winP(str[a], str[b]) ? a : b);
    }
    alive = next;
  });
  if (alive[0]) out[alive[0]].stage = 'won';
  return out;
}
/** How far a team got, in words: "out in the group stage", "out in the quarter-finals", "lost the final", "won it". */
export const stageWords = (s) => (s === 'won' ? 'won it' : s === 'final' ? 'lost the final' : `out in the ${s}`);
