// The first-run guide: what each step does and how a career goes. It opens once on a browser's first visit, and from
// the ? in the header. A native dialog: Esc closes it, the page behind takes no taps, focus comes back after.
const SEEN = 'seen-guide';

/** Whether this browser has seen the guide (private mode, where nothing is kept, counts as seen: no guide on every load). */
export function guideSeen() {
  try {
    return localStorage.getItem(SEEN) === '1';
  } catch {
    return true;
  }
}

function el(tag, props, ...kids) {
  const [t, ...cls] = tag.split('.');
  const e = document.createElement(t);
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat());
  return e;
}

// the four steps in the order of the header's buttons
const FRIENDLY = [
  ['Team', 'Start from a club to get its eleven, or tap a place and pick any player.'],
  ['Opponent', 'Play a real club, or a team the AI builds and prepares against yours.'],
  ['Instructions', 'Pick a plan, then go through the game phase by phase on the whiteboard and drag men where you want them. Anything you leave, they play their own game.'],
  ['Match', 'Watch in 2D or 3D. Open Change things to shout from the touchline, bring men on or change the plan; most men take a new plan in when the ball goes dead, and all of them at half-time. After the match, see whether they did what you asked.'],
];
const CAREER = [
  'Take charge of a real club. Each week you plan the training and pick the eleven for the match; the game works out the other results from club strength.',
  "You also play your country's cup. A level tie goes to penalties, in most cups after extra time.",
  'Your men learn your game in training and matches. The letter at the top of the club page, A to E, shows how well they know it.',
  'In the summer and January windows, ask the director for a player and he brings names you can afford. Other clubs bid for your men, and you can send young men out on loan.',
  'The board judges your points and your place against its aim. Fall too far short and it sacks you.',
  "Other clubs may offer you a job at a season's end or after a sacking. Take one and you move there with your record.",
];

// what this version holds, and what it does not yet (the release notes in STATE.md, v1.1)
const VERSION = [
  "13,354 real players at 458 clubs in 26 leagues, from this season's squads. Premier League players have match data; elsewhere a man's level comes from his market value and his abilities are estimated.",
  'Matches in 2D and 3D, with a TV and a tactical camera.',
  'Eight team plans, the whiteboard phase by phase, a job for any one man, Plan B, shouts and substitutions.',
  "Careers in each league's real format, with its domestic cup where it has one: training weeks, fitness, injuries, suspensions under each league's card rules, the board, contracts, the academy, transfers, loans and job offers.",
  "The Champions League, Europa League and Conference League: this season on their real draw and nights, then places from your league's final table (no qualifying rounds yet: a place goes straight to the league phase). Russian clubs are banned, as they are now.",
  "Outside Europe: the Copa Libertadores and Copa Sudamericana (the Libertadores' third-stage losers and group 3rds drop into the Sudamericana), the CONCACAF Champions Cup and the Leagues Cup (MLS and Liga MX pause for it), and the AFC Champions League Elite and Two. The first season plays the real field, draws and nights; later seasons take your league's places from its final table. Your matches play like any other; prize money comes to the next transfer window.",
  'International breaks on the real FIFA dates: nations call up your men by their level; they miss training, and any of your matches played meanwhile, and can come back jet-lagged or hurt. From 2027 to 2036 the World Cups, the Euros, the Copa América, the Africa Cup of Nations, the Asian Cup and the Gold Cup take some of them for weeks, and the leagues that pause for one pause in the game too.',
  "Second tiers: each league's real 2026/27 second tier, 436 clubs in 25 countries with their squads from Wikipedia (12 clubs whose squad could not be read have made-up men). Every season clubs go up and down in every country by its league's rules, play-offs included; MLS and Liga MX have none, as in reality. Go down and the board may keep you for the climb back, on a second tier's money, while clubs above come for your best men.",
  'Not yet: offers from second-tier clubs and starting a career at one, coaching a national team, the Intercontinental Cup, and Europe for the Swedish and Norwegian leagues (their seasons run January to December).',
];

/** Open the guide. `first`: the visit's automatic opening, whose button starts the game rather than closing a page. */
export function openGuide({ first = false } = {}) {
  if (document.querySelector('dialog.guide')) return;
  const dlg = el('dialog.guide', { 'aria-labelledby': 'guide-title' },
    el('div.gin', {},
      // the opening focus lands on the scrolling inside, at the top; Tab reaches this button first
      el('button.x', { type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, '×'),
      el('h2', { id: 'guide-title' }, 'How to play'),
      el('p.lead', {}, 'You are the coach: you pick real players and tell them how to play.'),
      el('h3', {}, 'Friendly: one match'),
      el('ol', {}, FRIENDLY.map(([n, t]) => el('li', {}, el('b', {}, n), ' ', t))),
      el('h3', {}, 'Career: one club, season after season'),
      el('ul', {}, CAREER.map((t) => el('li', {}, t))),
      el('p.hint', {}, 'Open this again from the ? at the top of the page.'),
      el('details.whatsin', {}, el('summary', {}, "What's in version 1.1"), el('ul', {}, VERSION.map((t) => el('li', {}, t)))),
      el('div.end', {}, el('button.go', { type: 'button', onclick: () => dlg.close() }, first ? 'Start' : 'Close'))));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // a tap on the shade around it
  dlg.addEventListener('close', () => {
    try {
      localStorage.setItem(SEEN, '1');
    } catch {
      /* private mode: nothing is kept */
    }
    dlg.remove();
  });
  document.body.append(dlg);
  dlg.showModal();
}
