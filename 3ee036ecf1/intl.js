// International duty (v1.1 row 8): who each nation calls in a FIFA window, what the men do there, when they come back
// and how far they flew; the tournaments from summer 2027 to 2036. Plain data and pure functions: career.js builds the
// pools from the men at the game's clubs and plays the days. Rules and sources: projects/coach-sim/research/
// 11-international-breaks.md (sections 0, 3, 5, 6, 8; P published, E ours) and its dates
// ~/coach-sim-work/s4int/research/int-2026-27.json; research/14-tournaments-2027-2036.md and its JSON
// ~/coach-sim-work/s8int/research/tourneys-2027-2036.json.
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
/** The tournaments that release men, summer 2027 to 2036 (research 11 section 3, research 14 section 1; P where research
 * 14's table says, the rest E from each one's last edition and cycle). A row: key, name, confederation ('all': the World
 * Cup), the release day (the Monday of the week before the week it starts, P rule), its first and last days, teams,
 * groups, how many of each group go through, how many best thirds, hosts (in whatever their places), the group rounds'
 * days and the knockout rounds' (days after the first day; the groups spread over a round's days), the third-place
 * match's day, the places (a confederation's strongest nations, a guest by its code, 'playoff': the strongest left
 * outside UEFA), and for 2030 the centenary days of Uruguay's, Argentina's and Paraguay's first matches (P). 2027's keys
 * stay 'gold' and 'afcon': saves name them. */
const ROWS = [
  // P: two groups of eight, four games each, the top four to the quarter-finals; Saudi Arabia the guest (research 14, 1.2)
  ['gold', 'Gold Cup', 'CONCACAF', '2027-06-07', '2027-06-17', '2027-07-11', 16, 2, 4, 0, [], [[0, 1], [4, 5], [8, 9], [12, 13]], [['quarter-finals', [16, 17]], ['semi-finals', [20, 21]], ['final', [24]]], null, { CONCACAF: 15, KSA: 1 }],
  // E: the 2023 and 2025 shape, six groups of four, the top two and the four best thirds to a round of 16; the Africa Cup
  // plays for third place the day before the final (E, as every edition after it)
  ['afcon', 'Africa Cup of Nations', 'CAF', '2027-06-07', '2027-06-19', '2027-07-17', 24, 6, 2, 4, ['KEN', 'UGA', 'TAN'], [[0, 1, 2], [4, 5, 6], [8, 9, 10]], [['round of 16', [13, 14, 15, 16]], ['quarter-finals', [19, 20]], ['semi-finals', [24]], ['final', [28]]], 27, { CAF: 24 }],
  // from December 2027: research 14 section 1 (dates P where its table says, the rounds E from each one's last edition)
  ['asian27', 'Asian Cup', 'AFC', '2027-12-13', '2027-12-23', '2028-01-21', 24, 6, 2, 4, ['KSA'], [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9], [10, 11, 12, 13]], [['round of 16', [15, 16, 17, 18]], ['quarter-finals', [21, 22]], ['semi-finals', [25, 26]], ['final', [29]]], null, { AFC: 24 }],
  ['euro28', 'European Championship', 'UEFA', '2028-05-29', '2028-06-09', '2028-07-09', 24, 6, 2, 4, ['ENG', 'SCO', 'WAL', 'IRL'], [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]], [['round of 16', [15, 16, 17, 18]], ['quarter-finals', [21, 22]], ['semi-finals', [25, 26]], ['final', [30]]], null, { UEFA: 24 }],
  ['copa28', 'Copa América', 'CONMEBOL', '2028-05-29', '2028-06-09', '2028-07-09', 16, 4, 2, 0, ['USA'], [[0, 1, 2, 3], [6, 7, 8, 9], [12, 13, 14, 15]], [['quarter-finals', [18, 19, 20, 21]], ['semi-finals', [24, 25]], ['final', [30]]], 29, { CONMEBOL: 10, CONCACAF: 6 }],
  ['ofc28', 'OFC Nations Cup', 'OFC', '2028-06-05', '2028-06-17', '2028-07-01', 8, 2, 2, 0, [], [[0], [3], [6]], [['semi-finals', [10]], ['final', [14]]], null, { OFC: 8 }],
  ['afcon28', 'Africa Cup of Nations', 'CAF', '2028-06-05', '2028-06-17', '2028-07-15', 24, 6, 2, 4, [], [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]], [['round of 16', [13, 14, 15, 16]], ['quarter-finals', [19, 20]], ['semi-finals', [24]], ['final', [28]]], 27, { CAF: 24 }],
  ['gold29', 'Gold Cup', 'CONCACAF', '2029-06-04', '2029-06-14', '2029-07-08', 16, 2, 4, 0, [], [[0, 1], [4, 5], [8, 9], [12, 13]], [['quarter-finals', [16, 17]], ['semi-finals', [20, 21]], ['final', [24]]], null, { CONCACAF: 16 }],
  ['wc30', 'World Cup', 'all', '2030-05-27', '2030-06-08', '2030-07-21', 48, 12, 2, 8, ['MAR', 'POR', 'ESP', 'URU', 'ARG', 'PAR'], [[5, 6, 7, 8, 9, 10], [11, 12, 13, 14, 15, 16], [17, 18, 19, 20, 21]], [['round of 32', [22, 23, 24, 25, 26, 27]], ['round of 16', [28, 29, 30, 31]], ['quarter-finals', [33, 34, 35]], ['semi-finals', [38, 39]], ['final', [43]]], 42, { UEFA: 16, CAF: 9, AFC: 8, CONCACAF: 6, CONMEBOL: 6, OFC: 1, playoff: 2 }, { early: [0, 1], cent: ['URU', 'ARG', 'PAR'] }],
  ['gold31', 'Gold Cup', 'CONCACAF', '2031-06-09', '2031-06-19', '2031-07-13', 16, 2, 4, 0, [], [[0, 1], [4, 5], [8, 9], [12, 13]], [['quarter-finals', [16, 17]], ['semi-finals', [20, 21]], ['final', [24]]], null, { CONCACAF: 16 }],
  ['afcon31', 'Africa Cup of Nations', 'CAF', '2031-06-09', '2031-06-21', '2031-07-19', 24, 6, 2, 4, [], [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]], [['round of 16', [13, 14, 15, 16]], ['quarter-finals', [19, 20]], ['semi-finals', [24]], ['final', [28]]], 27, { CAF: 24 }],
  ['euro32', 'European Championship', 'UEFA', '2032-05-31', '2032-06-11', '2032-07-11', 24, 6, 2, 4, ['ITA', 'TUR'], [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]], [['round of 16', [15, 16, 17, 18]], ['quarter-finals', [21, 22]], ['semi-finals', [25, 26]], ['final', [30]]], null, { UEFA: 24 }],
  ['copa32', 'Copa América', 'CONMEBOL', '2032-05-31', '2032-06-11', '2032-07-11', 16, 4, 2, 0, [], [[0, 1, 2, 3], [6, 7, 8, 9], [12, 13, 14, 15]], [['quarter-finals', [18, 19, 20, 21]], ['semi-finals', [24, 25]], ['final', [30]]], 29, { CONMEBOL: 10, CONCACAF: 6 }],
  ['asian32', 'Asian Cup', 'AFC', '2032-05-31', '2032-06-11', '2032-07-11', 24, 6, 2, 4, [], [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]], [['round of 16', [15, 16, 17, 18]], ['quarter-finals', [21, 22]], ['semi-finals', [25, 26]], ['final', [30]]], null, { AFC: 24 }],
  ['ofc32', 'OFC Nations Cup', 'OFC', '2032-06-07', '2032-06-19', '2032-07-03', 8, 2, 2, 0, [], [[0], [3], [6]], [['semi-finals', [10]], ['final', [14]]], null, { OFC: 8 }],
  ['gold33', 'Gold Cup', 'CONCACAF', '2033-06-06', '2033-06-16', '2033-07-10', 16, 2, 4, 0, [], [[0, 1], [4, 5], [8, 9], [12, 13]], [['quarter-finals', [16, 17]], ['semi-finals', [20, 21]], ['final', [24]]], null, { CONCACAF: 16 }],
  ['afcon33', 'Africa Cup of Nations', 'CAF', '2033-06-06', '2033-06-18', '2033-07-16', 24, 6, 2, 4, [], [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]], [['round of 16', [13, 14, 15, 16]], ['quarter-finals', [19, 20]], ['semi-finals', [24]], ['final', [28]]], 27, { CAF: 24 }],
  ['wc34', 'World Cup', 'all', '2035-01-01', '2035-01-11', '2035-02-18', 48, 12, 2, 8, ['KSA'], [[0, 1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 11], [12, 13, 14, 15, 16]], [['round of 32', [17, 18, 19, 20, 21, 22]], ['round of 16', [23, 24, 25, 26]], ['quarter-finals', [28, 29, 30]], ['semi-finals', [33, 34]], ['final', [38]]], 37, { UEFA: 16, CAF: 9, AFC: 8, CONCACAF: 6, CONMEBOL: 6, OFC: 1, playoff: 2 }],
  ['gold35', 'Gold Cup', 'CONCACAF', '2035-06-04', '2035-06-14', '2035-07-08', 16, 2, 4, 0, [], [[0, 1], [4, 5], [8, 9], [12, 13]], [['quarter-finals', [16, 17]], ['semi-finals', [20, 21]], ['final', [24]]], null, { CONCACAF: 16 }],
  ['afcon35', 'Africa Cup of Nations', 'CAF', '2035-06-04', '2035-06-16', '2035-07-14', 24, 6, 2, 4, [], [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]], [['round of 16', [13, 14, 15, 16]], ['quarter-finals', [19, 20]], ['semi-finals', [24]], ['final', [28]]], 27, { CAF: 24 }],
  ['euro36', 'European Championship', 'UEFA', '2036-06-02', '2036-06-13', '2036-07-13', 24, 6, 2, 4, [], [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]], [['round of 16', [15, 16, 17, 18]], ['quarter-finals', [21, 22]], ['semi-finals', [25, 26]], ['final', [30]]], null, { UEFA: 24 }],
  ['copa36', 'Copa América', 'CONMEBOL', '2036-06-02', '2036-06-13', '2036-07-13', 16, 4, 2, 0, [], [[0, 1, 2, 3], [6, 7, 8, 9], [12, 13, 14, 15]], [['quarter-finals', [18, 19, 20, 21]], ['semi-finals', [24, 25]], ['final', [30]]], 29, { CONMEBOL: 10, CONCACAF: 6 }],
  ['asian36', 'Asian Cup', 'AFC', '2036-06-02', '2036-06-13', '2036-07-13', 24, 6, 2, 4, [], [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]], [['round of 16', [15, 16, 17, 18]], ['quarter-finals', [21, 22]], ['semi-finals', [25, 26]], ['final', [30]]], null, { AFC: 24 }],
  ['ofc36', 'OFC Nations Cup', 'OFC', '2036-06-09', '2036-06-21', '2036-07-05', 8, 2, 2, 0, [], [[0], [3], [6]], [['semi-finals', [10]], ['final', [14]]], null, { OFC: 8 }],
];
const iso = (t) => dayOf(...t.split('-').map(Number));
export const TOURNEYS = ROWS.map(([key, name, conf, rel, a, b, n, groups, adv, thirds, hosts, md, ko, third, places, cent]) => {
  const start = iso(a), at = (k) => start + k;
  return { key, name, conf, from: iso(rel), start, end: iso(b), n, groups, adv, thirds, hosts, places, md: md.map((r) => r.map(at)),
    ko: ko.map(([s, ks]) => [s, ks.map(at)]), third: third == null ? null : at(third),
    // in the European season (December to February): the men come straight back, as from a window (E)
    mid: [12, 1, 2].includes(parts(start).m), ...(cent && { early: cent.early.map(at), cent: cent.cent }) };
});
/** The windows a day can see coming, by first day: [{id, a (the Monday), b (the last match day), games (match days),
 * tours (the tournaments it releases men for), call (the first day a man leaves: a tournament's release can be a week
 * before the window's Monday, as the 2030 World Cup's is), solo}]. A tournament within 13 days of a window goes with it;
 * one with no window near (the Asian Cup of December 2027, the World Cup of January 2035) is a window of its own (solo:
 * only its nations call men). */
export function windowsNear(day) {
  const y = parts(day).y, out = [...windowsOf(y), ...windowsOf(y + 1)].map(([a, b]) => ({ id: a, a, b, games: (GAMES[b - a + 1] ?? GAMES[9]).map((k) => a + k), tours: [], call: a }));
  for (const T of TOURNEYS) {
    const ty = parts(T.from).y;
    if (ty < y || ty > y + 1) continue;
    const W = out.find((w) => !w.solo && Math.abs(w.a - T.from) <= 13);
    if (W) { W.tours.push(T); W.call = Math.min(W.call, T.from); } else out.push({ id: T.from, a: T.from, b: T.end, games: [], tours: [T], call: T.from, solo: true });
  }
  for (const W of out) W.tour = W.tours.length > 0;
  return out.sort((p, q) => p.a - q.a);
}
/** Notice: the clubs hear 15 days before the Monday (P, RSTP Annexe 1). */
export const NOTICE = 15;
/** Back at the club: the Wednesday after the last match, plus a day in his confederation, two from another (P). */
export const backDay = (W, same) => W.b + 1 + (same ? 1 : 2);
/** After a tournament: about 21 days off after his team's last match, 28 after a semi-final or the final (E from
 * FIFA's 21-day off-season, P, and the 2026 World Cup returns, research 7). A tournament in the European season sends
 * them straight back (career.js dutyOf). */
export const restAfter = (stage) => (['semi-finals', 'third', 'fourth', 'final', 'won'].includes(stage) ? 28 : 21);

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
/** A nation with no man at the game's clubs (E: weaker than one with some, whose men outside the game count at FILL). */
const OUT = 0.4;
/** Who plays the tournament T, strongest first: its hosts, then each of its places: a confederation's strongest nations
 * by strengthOf (its hosts counted in), a guest by its code, 'playoff' the strongest left outside UEFA (E: the
 * qualifiers are not played). A place the pack's nations cannot fill goes to a nation outside the game ('OFC 4'), at
 * OUT. str: {code: strength}. */
export function entrants(T, str) {
  const out = (T.hosts ?? []).filter((k) => NATIONS[k]), conf = (k) => NATIONS[k]?.[1], s = (k) => str[k] ?? OUT;
  const best = (f) => Object.keys(str).filter((k) => !out.includes(k) && f(k)).sort((a, b) => str[b] - str[a]);
  for (const [p, n] of Object.entries(T.places)) {
    if (p === 'playoff') continue;
    if (NATIONS[p]) { if (!out.includes(p)) out.push(p); continue; }
    const have = out.filter((k) => conf(k) === p).length, add = best((k) => conf(k) === p).slice(0, Math.max(0, n - have));
    out.push(...add);
    for (let i = have + add.length; i < n; i++) out.push(`${p} ${i + 1}`);
  }
  out.push(...best((k) => conf(k) && conf(k) !== 'UEFA').slice(0, T.places.playoff ?? 0));
  for (let i = out.length; i < T.n; i++) out.push(`${T.conf} ${i + 1}`);
  return out.slice(0, T.n).sort((a, b) => s(b) - s(a));
}
/** A group's rounds: four teams meet each other once over three; eight meet four of the others each over four (P for the
 * 2027 Gold Cup: four games each; the pairings E). */
const RR = {
  4: [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]],
  8: [[[0, 1], [2, 3], [4, 5], [6, 7]], [[0, 2], [1, 3], [4, 6], [5, 7]], [[0, 5], [1, 4], [2, 7], [3, 6]], [[0, 7], [1, 6], [2, 5], [3, 4]]],
};
/** The tournament played out from strengths: {code: {stage reached ('group stage', ..., 'semi-finals', 'third',
 * 'fourth', 'final', 'won'), days: his team's match days}}. Groups by pots of strength (E), each group's matches of a round
 * on one of its days, the top `adv` of each group and the best thirds through, knockouts by a bracket of the group order
 * (E: not the real draw), the semi-finals' losers to the third-place match where there is one. u(key) a die. */
export function playTourney(T, teams, str, u) {
  const G = T.groups, s = (k) => str[k] ?? OUT, pots = [], out = {};
  for (let i = 0; i < teams.length; i += G) pots.push(teams.slice(i, i + G).map((k) => [u(`pot:${k}`), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k));
  const groups = Array.from({ length: G }, (_, g) => pots.map((p) => p[g]).filter(Boolean));
  const rows = groups.map((g, gi) => {
    const pts = Object.fromEntries(g.map((k) => [k, 0]));
    RR[g.length > 4 ? 8 : 4].forEach((pairs, r) => pairs.forEach(([i, j]) => {
      const a = g[i], b = g[j], days = T.md[r];
      if (!a || !b || !days) return;
      // 2030: Uruguay, Argentina and Paraguay open at home on the centenary days (P)
      const h = T.cent && r === 0 ? Math.max(T.cent.indexOf(a), T.cent.indexOf(b)) : -1;
      const day = h >= 0 ? T.early[Math.floor((h * T.early.length) / T.cent.length)] : days[Math.floor((gi * days.length) / G)];
      for (const k of [a, b]) (out[k] ??= { stage: 'group stage', days: [] }).days.push(day);
      const x = u(`g:${a}:${b}`), d = 0.25, p = winP(s(a), s(b)) * (1 - d);
      if (x < p) pts[a] += 3; else if (x < p + d) { pts[a]++; pts[b]++; } else pts[b] += 3;
    }));
    return g.map((k) => [k, pts[k] + s(k) * 0.01 + u(`tb:${k}`) * 0.001]).sort((a, b) => b[1] - a[1]);
  });
  const place = (r) => rows.map((x) => x[r]).filter(Boolean), go = [];
  for (let r = 0; r < T.adv; r++) go.push(...place(r));
  if (T.thirds) go.push(...place(T.adv).sort((a, b) => b[1] - a[1]).slice(0, T.thirds));
  // the knockout's last rounds as many as the teams fill (all of them with a full field)
  const ko = T.ko.slice(Math.max(0, T.ko.length - Math.floor(Math.log2(Math.max(1, go.length))))), field = go.slice(0, 2 ** ko.length).map(([k]) => k);
  // 1 v last, 2 v next to last ... laid out so the best two can only meet in the final
  const order = (m) => (m < 2 ? [0].slice(0, m) : m === 2 ? [0, 1] : order(m / 2).flatMap((x) => [x, m - 1 - x]));
  let alive = order(field.length).map((x) => field[x]);
  const semi = [];
  ko.forEach(([name, days]) => {
    const next = [];
    for (let i = 0; i < alive.length; i += 2) {
      const a = alive[i], b = alive[i + 1], day = days[Math.floor(((i / 2) * days.length) / (alive.length / 2))];
      for (const k of [a, b]) { out[k].stage = name; out[k].days.push(day); }
      const w = u(`k:${a}:${b}`) < winP(s(a), s(b)) ? a : b;
      next.push(w);
      if (name === 'semi-finals') semi.push(w === a ? b : a);
    }
    alive = next;
  });
  if (alive[0]) out[alive[0]].stage = 'won';
  if (T.third != null && semi.length === 2) {
    const [a, b] = semi, w = u(`3:${a}:${b}`) < winP(s(a), s(b)) ? a : b;
    for (const k of semi) { out[k].stage = k === w ? 'third' : 'fourth'; out[k].days.push(T.third); }
  }
  return out;
}
/** How far a team got, in words: "out in the group stage", "out in the quarter-finals", "finished third", "lost the
 * final", "won it". */
export const stageWords = (s) => (s === 'won' ? 'won it' : s === 'final' ? 'lost the final' : s === 'third' || s === 'fourth' ? `finished ${s}` : `out in the ${s}`);
