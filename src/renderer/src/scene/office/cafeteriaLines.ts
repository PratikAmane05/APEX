// Break-room small-talk — dev-team edition.
//
// Two kinds of line:
//   • solo  — one quip shown above a single agent at a break spot
//   • pair  — a two-beat exchange between two agents at the same table
//
// Lines are kept short so they fit the ThoughtBubble (≈MAX_WIDTH). Character
// keys match AgentCharacterName; anyone without bespoke lines falls back to
// the shared GENERIC pool so the floor never feels empty.

import type { AgentCharacterName } from './cast';

/** Where an agent is lingering — picks a contextual line pool. */
export type BreakSpot = 'coffee' | 'vending' | 'snack' | 'table';

const pick = <T,>(arr: readonly T[], seed: number): T =>
  arr[((seed % arr.length) + arr.length) % arr.length];

// ─── solo lines, by spot ─────────────────────────────────────────────────────

const COFFEE: readonly string[] = [
  'is this decaf? who switched it',
  "we're out of beans again",
  'first cup. definitely not the fifth.',
  'the coffee here is load-bearing',
  'who took my mug?',
  'strong opinions about pour-over',
];

const VENDING: readonly string[] = [
  'the machine ate my dollar',
  'B4… please be the pretzels',
  "it's stuck. of course it is.",
  'shaking it. gently. respectfully.',
  'one (1) emotional-support snack',
  'A1 again. living dangerously.',
];

const SNACK: readonly string[] = [
  'who finished the chips??',
  'just a little treat',
  "these are everyone's? cool cool cool",
  'second breakfast',
  'stress-eating is valid engineering',
];

const TABLE: readonly string[] = [
  'big sprint. lots of PRs.',
  'just five more minutes',
  'did you see the retro notes?',
  'pretending to read my Jira tickets',
  'I needed this break, honestly',
  "do NOT tell Apex I'm in here",
];

const SPOT_POOL: Record<BreakSpot, readonly string[]> = {
  coffee: COFFEE, vending: VENDING, snack: SNACK, table: TABLE,
};

// ─── character flavour — overrides the generic pool when present ─────────────

const BY_CHARACTER: Partial<Record<AgentCharacterName, readonly string[]>> = {
  legend:  ['fleet status: nominal', "no deploys before coffee. that's the rule.", 'orchestrating from the break room', 'watching all the dashboards'],
  jim:      ['two PRs open, one half-baked idea', 'just here for the gossip', 'waiting for CI to finish', 'the build is probably fine'],
  pam:      ['designing the new onboarding flow', 'wireframes on a napkin', 'the UX of this vending machine is bad'],
  dwight:   ['security audit in progress', 'hardening the perimeter', 'least privilege applies here too', 'this fridge needs a secrets rotation'],
  kevin:    ['the query is NOT ready', 'why waste time say lot word', 'data wants snack too', 'cookie? cookie.'],
  angela:   ['the CI pipeline is filthy', 'code review committee, 3pm', "I'm judging your commit messages"],
  oscar:    ["actually, it's O(log n)", 'well, actually…', 'the sprint budget is concerning'],
  stanley:  ['is the build green yet?', 'are we done?', 'crossword and coffee. leave me be.', "I'll retire before this compiles"],
  phyllis:  ['pair programming with Reed later', 'knitting and async functions'],
  andy:     ['deployed to prod last quarter', 'rit-dit-dit, ship it!', "I went to a bootcamp, ever heard of it?"],
  kelly:    ['did you HEAR what got merged??', 'so. much. to tell you.', 'I am the DEPLOYMENT queen'],
  ryan:     ["I'm kind of a big deal", 'infrastructure needs caffeine', 'spinning up a side project, actually'],
  toby:     ['I should document that…', 'the runbook for this break is fine', 'no one ever pairs with me'],
  creed:    ['which environment is this again?', "I've seen worse in production", "there's a cron job. under my desk."],
  meredith: ['is it 5pm yet?', 'someone push the hotfix?'],
};

/** A solo break-room line. Character flavour ~60% of the time, else the line
 *  fits the spot the agent is standing at. `seed` keeps it deterministic per
 *  call site (avoids Math.random, which Pixi/Electron CSP-safe code prefers). */
export function pickSoloLine(character: AgentCharacterName, spot: BreakSpot, seed: number): string {
  const flavour = BY_CHARACTER[character];
  if (flavour && seed % 5 < 3) return pick(flavour, Math.floor(seed / 5));
  return pick(SPOT_POOL[spot], seed);
}

// ─── paired exchanges (two agents at one table) ──────────────────────────────
//
// Each exchange is a list of beats that ALTERNATE between the two agents:
// beat[0] = the speaker who sat down, beat[1] = their table-mate, beat[2] =
// speaker again, and so on. The director plays them out one beat at a time.
// Lines are trimmed to fit the thought cloud; longer ones auto-truncate.

type Exchange = readonly string[];

// Generic banter — works between any two agents.
const EXCHANGES: readonly Exchange[] = [
  ["did CI pass?", "...don't look."],
  ['standup ran 40 minutes.', "could've been an email."],
  ['who merged to main without a PR?', "we don't talk about it."],
  ["this ticket's been open since Q2.", 'which Q2?', '...exactly.'],
  ['do you love your job?', 'I love… the benefits.', "that's a yes."],
  ['how old is this codebase?', 'old enough to drink.', '...and it has.'],
  ['is a hotfix a feature?', 'technically.', 'I know, right?'],
  ['why few test when lot prod?', '...genuinely profound.', 'I know.'],
  ['I am not a bad engineer.', '...', 'not a great one either.', 'there it is.'],
  ['I love TypeScript more than people.', 'including us?', 'especially you.'],
  ['tabs or spaces?', 'tabs.', "...I'm sorry."],
  ['did you miss me at standup?', 'no.', 'a little?', '...there it is.'],
  ["I've watched that clock since 4.", "weren't you reviewing PRs?", 'watching the clock.'],
  ['what does this repo do again?', 'ships software.', 'sure, yeah.'],
  ["that's not how git works.", 'I know.', 'then why?', 'faster.'],
  ["I'm not a context-switcher.", 'you just switched contexts.', 'for the snack.'],
  ['I went to a prestigious bootcamp.', 'nobody cares.', 'I went to a prestigious bootcamp.', 'still nobody cares.'],
  ['I have a lot of technical debt.', 'I can tell.', 'is that bad?', 'for us? yes.'],
  ['why are you the way you are?', '...', 'honestly.'],
  ['stop looking at my screen.', 'you stop looking at my screen.'],
  ['sign off on this PR.', "what's in it?", "doesn't matter.", '...fine.'],
  ["you can't push that.", 'I just did.', "gonna revert it?", '...no.'],
  ["that's a fire drill.", "incident hasn't been declared yet."],
  ['I refactored your module.', "I'll read the diff.", 'fair.'],
  ['on-call rotation?', 'especially that.', 'of course.'],
  ["just seeing if you'd answer.", 'I hate Slack.', 'I know.'],
  ['a little tech debt, not a lot.', "that's not how debt works.", 'it is now.'],
  ['fastest engineer in the office?', 'and other times?', 'other times I know it.'],
  ["who's on the next on-call shift?", '...you are.', 'every time.'],
  ['I started the outage.', "no you didn't.", 'in the logs, I did.'],
  ['is today a day ending in Y?', 'yes.', 'then no deploys.'],
  ['you look focused today.', '...I know.'],
  ["I'm better than you at vim.", 'probably.', 'definitely.', 'sure.'],
  ["I'm a nice code reviewer.", "you're okay.", 'nicest thing you\'ve said.'],
  ['are you okay?', "I've been worse.", 'when?', "can't narrow it down."],
  ["there's a bug in prod.", 'where?', '...you wrote it.', 'legacy.'],
  ["we're not in a death march.", "you're the tech lead.", 'exactly.'],
  ['can I deploy now?', '...', "I'm asking nicely.", 'no.'],
  ['the dashboard is red.', 'I see it.', 'are you—', 'I see it.'],
  ['merged without review again?', 'it was a one-liner.', '...', 'it was two.'],
  ['ever read the contributing guide?', 'once.', 'when?', 'to add to it.'],
  ['estimate: two weeks.', 'four weeks.', 'two.', 'four.', 'fine. three.'],
  ['coffee or a nap?', 'yes.', '...which?', 'yes.'],
  ['the PR has 47 comments.', 'from who?', '...', 'from me.', 'of course.'],
  ['I ship fast.', 'you broke prod twice this week.', 'I ship.', 'fair.'],
  ['pair with me?', 'sure.', 'I drive.', '...sure.'],
];

// Keyed off the SPEAKER so, when the right character sits down first, they get
// to open with their signature bit.
const KEYED_EXCHANGES: Partial<Record<AgentCharacterName, Exchange>> = {
  legend:  ['fleet health check.', '...everything is fine.'],
  dwight:   ['unauthorized access is not a joke.', "nobody touched your config, Max."],
  kevin:    ['why few word when lot word?', '...just log the words, Kai.'],
  kelly:    ["okay don't freak out, but—", "I'm already freaking out."],
  oscar:    ['well, actually—', '...here we go.'],
  angela:   ['this codebase is filthy.', "it's a break room, Vera."],
  creed:    ['which stack are we on again?', '...we sit next to each other.'],
  stanley:  ['is the build green?', 'no, Reed.', '...did I stutter?'],
  andy:     ['I shipped to prod.', 'once.', '...I shipped to prod.'],
  jim:      ['question.', 'yes.', 'nothing. just checking.'],
};

/** A multi-beat exchange for two agents sharing a table. Beats alternate:
 *  index 0 = `speaker`, 1 = the table-mate, 2 = speaker, … */
export function pickExchange(speaker: AgentCharacterName, seed: number): Exchange {
  const keyed = KEYED_EXCHANGES[speaker];
  if (keyed && seed % 4 === 0) return keyed;
  return pick(EXCHANGES, seed);
}
