// Curated workplace phrases and vocabulary, by role. Pure data: no storage, safe anywhere.

export type Role = 'executive' | 'marketer' | 'product' | 'engineer'
export type EntryKind = 'phrase' | 'word'

export interface Entry {
  /** Stable across releases (role + term), because learning progress is keyed by it. */
  id: string
  role: Role
  kind: EntryKind
  term: string
  meaning: string
  example: string
}

export const ROLES: { id: Role; label: string; blurb: string }[] = [
  { id: 'executive', label: 'Executive', blurb: 'Boardroom and leadership language' },
  { id: 'marketer', label: 'Marketer', blurb: 'Funnels, campaigns and positioning' },
  { id: 'product', label: 'Product manager', blurb: 'Roadmaps, scope and prioritising' },
  { id: 'engineer', label: 'Engineer', blurb: 'Reliability, code and incidents' },
]

export const isRole = (x: unknown): x is Role => ROLES.some((r) => r.id === x)

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

type Row = [term: string, meaning: string, example: string]

function build(role: Role, phrases: Row[], words: Row[]): Entry[] {
  const make = (kind: EntryKind) => ([term, meaning, example]: Row): Entry => ({ id: `${role}-${slug(term)}`, role, kind, term, meaning, example })
  return [...phrases.map(make('phrase')), ...words.map(make('word'))]
}

const executive = build(
  'executive',
  [
    ['Move the needle', 'Make a difference large enough to show up in the numbers.', 'A new logo is nice, but it will not move the needle on revenue this quarter.'],
    ['Line of sight', 'A clear view of how today’s work leads to a goal or result.', 'Every team should have line of sight to the company’s top three priorities.'],
    ['Take it offline', 'Discuss it separately, outside the current meeting.', 'This is a detail for two people, so let’s take it offline.'],
    ['Double-click on', 'Go deeper into one topic.', 'Can we double-click on the churn number before we move on?'],
    ['Get buy-in', 'Win agreement and active support from the people affected.', 'We need buy-in from finance before we announce the hiring plan.'],
    ['Park it', 'Set a topic aside on purpose, to come back to it later.', 'Pricing is a bigger conversation, so let’s park it and finish the roadmap.'],
    ['Boil the ocean', 'Try to do something so large it is not practical.', 'Let’s start with one region rather than try to boil the ocean.'],
    ['Circle back', 'Return to a topic later, once there is more to say.', 'I’ll circle back with you on the budget once legal has replied.'],
  ],
  [
    ['Stakeholder', 'Anyone with an interest in, or who is affected by, a decision or project.', 'List the key stakeholders before the reorganisation is announced.'],
    ['Run rate', 'A projection of yearly performance from a shorter period, for example one month × 12.', 'At the current run rate we will pass ten million in revenue by December.'],
    ['Headwinds', 'Conditions that make progress harder. The opposite is tailwinds.', 'Currency headwinds cut our margin by two points.'],
    ['Mandate', 'The authority and responsibility given to a person or team to act.', 'The new head of operations has a clear mandate to cut delivery times.'],
    ['Runway', 'How long the company can operate before it runs out of cash.', 'With the current burn we have eighteen months of runway.'],
    ['Governance', 'The rules and processes by which an organisation is directed and controlled.', 'Stronger governance means every spend over a threshold gets a second approval.'],
    ['Attrition', 'The rate at which people leave, or are lost, over time and are not replaced.', 'Attrition in the sales team rose to fifteen percent this year.'],
    ['EBITDA', 'Earnings before interest, taxes, depreciation and amortisation: a rough measure of operating profit.', 'The board tracks EBITDA rather than net profit because it ignores financing choices.'],
  ],
)

const marketer = build(
  'marketer',
  [
    ['Top of funnel', 'The earliest stage of the buying journey, when people are just becoming aware of you.', 'Our blog drives top-of-funnel traffic, but few of those readers are ready to buy.'],
    ['Bottom of funnel', 'The final stage, when someone is close to deciding to buy.', 'Case studies and free trials work best at the bottom of the funnel.'],
    ['Call to action', 'The prompt that tells the audience what to do next, such as a button or a line of text.', 'The page has a strong headline but a weak call to action.'],
    ['Cut through the noise', 'Get noticed when the audience is flooded with competing messages.', 'A short, honest subject line helps us cut through the noise in the inbox.'],
    ['Pain point', 'A specific problem that customers are frustrated by and want solved.', 'Slow onboarding is the biggest pain point we hear in interviews.'],
    ['Value proposition', 'The clear promise of the benefit a customer gets and why it beats the alternatives.', 'Our value proposition is simple: set up in ten minutes, no training needed.'],
    ['Test and learn', 'Try small experiments, measure them, and use the results to decide what to do next.', 'We take a test-and-learn approach: two subject lines, then roll out the winner.'],
    ['Go-to-market', 'The plan for how a product reaches customers: who, where, with what message and price.', 'The go-to-market plan covers pricing, channels and the launch date.'],
  ],
  [
    ['Conversion', 'A visitor completing the action you want, such as buying or signing up.', 'The new checkout lifted conversion from two to three percent.'],
    ['Segmentation', 'Splitting an audience into groups that share needs or behaviour, to target them better.', 'Segmentation by industry showed that finance customers respond best.'],
    ['Attribution', 'Working out which touchpoints deserve credit for a sale or sign-up.', 'Last-click attribution gives too much credit to branded search.'],
    ['Persona', 'A fictional but research-based profile of a typical customer.', 'Our main persona is a busy operations manager at a mid-sized firm.'],
    ['Churn', 'The share of customers who stop buying or cancel in a period.', 'Monthly churn fell once we added an onboarding email series.'],
    ['Click-through rate', 'The percentage of people who click after seeing an ad, email or link. Often shortened to CTR.', 'The click-through rate on the second ad was double the first.'],
    ['Customer acquisition cost', 'The average amount spent to win one new customer. Often shortened to CAC.', 'Paid social has a customer acquisition cost twice that of referrals.'],
    ['Positioning', 'The place your product holds in the customer’s mind relative to competitors.', 'Our positioning is the simple, affordable option for small teams.'],
  ],
)

const product = build(
  'product',
  [
    ['Scope creep', 'Gradual growth of a project’s requirements after work has started.', 'Each “small addition” was reasonable, but together they were classic scope creep.'],
    ['Table stakes', 'The features customers expect, which you need just to compete.', 'Single sign-on is table stakes for enterprise buyers.'],
    ['Jobs to be done', 'A way of describing what a customer is trying to achieve, rather than who they are.', 'Using jobs to be done, people hire our app to prove they finished the work.'],
    ['Product-market fit', 'When a product satisfies a strong demand in a market, so customers pull it from you.', 'Retention is flat after month three, which suggests we have product-market fit.'],
    ['Fail fast', 'Test ideas quickly and cheaply so the weak ones are dropped early.', 'We prototyped in a week to fail fast before committing the team.'],
    ['Close the loop', 'Go back to the people involved and tell them what happened.', 'Please close the loop with the customers who asked for this feature.'],
    ['Nice-to-have', 'Something valuable but not required for launch. The opposite is a must-have.', 'Dark mode is a nice-to-have, so it goes after the payments work.'],
    ['Definition of done', 'The agreed checklist a piece of work must meet to count as finished.', 'Our definition of done includes tests, documentation and a demo.'],
  ],
  [
    ['Backlog', 'The ordered list of work waiting to be done.', 'I trimmed the backlog from three hundred items to the forty that matter.'],
    ['Roadmap', 'A plan showing what the team intends to build and roughly when.', 'The roadmap shows themes by quarter, not exact dates.'],
    ['Iteration', 'One cycle of building, releasing and learning, repeated to improve the product.', 'After the third iteration, sign-up completion reached eighty percent.'],
    ['Dependency', 'Something a piece of work needs from another team or task before it can finish.', 'The launch has a dependency on the new billing service.'],
    ['Epic', 'A large body of work that is broken into smaller stories.', 'The “team accounts” epic is split into eight stories.'],
    ['Cohort', 'A group of users who share a starting point, such as the month they joined.', 'The January cohort retains better than the one from March.'],
    ['Hypothesis', 'A testable statement of what you believe will happen and why.', 'Our hypothesis is that a shorter form will raise completion.'],
    ['Trade-off', 'Giving up one thing to get another, because you cannot have both.', 'Faster delivery comes with a trade-off in polish.'],
  ],
)

const engineer = build(
  'engineer',
  [
    ['Technical debt', 'The future cost of a quick shortcut taken now instead of a better solution.', 'We shipped fast, and now the technical debt slows every change in that module.'],
    ['Single point of failure', 'One component whose failure stops the whole system.', 'The one database server is a single point of failure.'],
    ['Premature optimization', 'Making code faster before you know it is the bottleneck, at the cost of clarity.', 'Caching that rarely runs is premature optimization.'],
    ['Happy path', 'The normal flow where everything goes right and no errors occur.', 'The tests cover the happy path, but not what happens when payment fails.'],
    ['Root cause', 'The underlying reason a problem happened, not just its visible symptom.', 'Restarting the server hid the issue, but the root cause was a memory leak.'],
    ['Bikeshedding', 'Spending too long on small, easy-to-understand details while big issues go unexamined.', 'Twenty comments about variable names is bikeshedding.'],
    ['Blast radius', 'How much of the system, or how many users, a change or failure can affect.', 'Releasing to one percent of users keeps the blast radius small.'],
    ['LGTM', 'Looks good to me: a reviewer’s short approval of a change.', 'I read the diff, ran it locally, and left an LGTM.'],
  ],
  [
    ['Latency', 'The time between a request being made and a response arriving.', 'Median latency is fine, but a few requests take several seconds.'],
    ['Throughput', 'How much work a system completes in a given time, such as requests per second.', 'Adding workers doubled the throughput of the queue.'],
    ['Idempotent', 'Safe to repeat: doing it many times has the same effect as doing it once.', 'Make the payment endpoint idempotent so a retry cannot charge twice.'],
    ['Refactor', 'Restructure code to improve it without changing what it does.', 'I will refactor the parser first so the new feature is easy to add.'],
    ['Regression', 'A change that breaks something that used to work.', 'The new release caused a regression in the search filters.'],
    ['Observability', 'How well you can understand what a system is doing from its logs, metrics and traces.', 'Better observability would have shown us the slow query in minutes.'],
    ['Deprecate', 'Mark something as outdated and planned for removal, while it still works for now.', 'We will deprecate the v1 API and remove it in six months.'],
    ['Concurrency', 'Handling several tasks during overlapping periods of time.', 'The bug only appears under concurrency, when two requests update the same row.'],
  ],
)

export const ENTRIES: Entry[] = [...executive, ...marketer, ...product, ...engineer]

export const entriesFor = (role: Role): Entry[] => ENTRIES.filter((e) => e.role === role)
