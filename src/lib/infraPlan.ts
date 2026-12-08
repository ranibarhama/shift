/**
 * The Ignis infrastructure plan (R&D, 30 Nov 2026), as data — the backlog and
 * the scope of work that Phase 2 · 4 · Updated Backlog Tasks & Resources shows.
 *
 * Everything here is a starting value: each task's fields can be edited on the
 * page, and an edit is saved on top of what this file says (src/lib/taskPlan.ts).
 * Client-safe (plain data).
 */

/** Who the work lands on. Effort is estimated in person-weeks per role. R&D is mobile + web. */
export const ROLES = [
  { key: "mobile", label: "Mobile", rnd: true },
  { key: "web", label: "Web & backend", rnd: true },
  { key: "design", label: "Designer", rnd: false },
  { key: "data", label: "Analyst", rnd: false },
  { key: "marketing", label: "Marketer", rnd: false },
  { key: "product", label: "Product", rnd: false },
  { key: "ops", label: "Ops", rnd: false },
] as const;

export type RoleKey = (typeof ROLES)[number]["key"];

/**
 * When a task is built. Waves follow the order of the architecture frames; the
 * last three aren't waves but where the plan puts the rest. Stored with the task —
 * rename `label` freely, never `key`.
 */
export const WAVES = [
  {
    key: "A",
    label: "Wave A",
    name: "Frames 1–2",
    delivers:
      "Mobile ticket to MR (1.7–1.9, and the build and release in 1.11 and 1.12), the brain interface (2.10), the backlog generator (2.11), Controller UX (2.9), and web ticket to production with the no-MR path (4.3). Platform: the agent runtime (7.6).",
  },
  {
    key: "B",
    label: "Wave B",
    name: "Frame 3, skills and gates",
    delivers:
      "Rollout gates (1.10). The frame 6 skills: professional skills and gates (7.1). Platform: eval with a web dashboard (7.2).",
  },
  {
    key: "C",
    label: "Wave C",
    name: "Frames 4–5",
    delivers:
      "Android and iOS risk routing (4.5, 4.6) and outside agents integrations (5.1). Platform: the learning loop (7.3) and the Newton alternative (7.4).",
  },
  { key: "after", label: "After wave C", name: "Not entering this plan", delivers: "" },
  { key: "clarify", label: "Needs clarification", name: "Scope it before estimating", delivers: "" },
  { key: "dropped", label: "Not needed", name: "Merged into another task, or already covered", delivers: "" },
  { key: "none", label: "No wave", name: "Done before the plan, or not placed yet", delivers: "" },
] as const;

export type WaveKey = (typeof WAVES)[number]["key"];

/** The three waves that carry work, in order. */
export const BUILD_WAVES: WaveKey[] = ["A", "B", "C"];

/** The infrastructure plan's own items, with R&D's numbering. A task points at the item that delivers it. */
export const PLAN_ITEMS = [
  { key: "1", name: "Ticket to production, web and backend" },
  { key: "1b", name: "Controller UX" },
  { key: "2", name: "Eval with web dashboard" },
  { key: "3", name: "Dynamic multi-agent infrastructure" },
  { key: "4", name: "Outside agents integrations" },
  { key: "5", name: "Professional skills and gates" },
  { key: "6", name: "Brain as an interface" },
  { key: "7", name: "Newton alternative" },
  { key: "8", name: "Always-improving code with skills" },
  { key: "9.1", name: "Mobile: shared verification contract" },
  { key: "9.2", name: "Mobile: Android verification" },
  { key: "9.3", name: "Mobile: iOS verification" },
  { key: "9.4", name: "Mobile: post-release gates" },
  { key: "9.5", name: "Mobile: Android ticket to production" },
  { key: "9.6", name: "Mobile: iOS ticket to production" },
  { key: "10", name: "Backlog generator agent" },
] as const;

export type PlanItemKey = (typeof PLAN_ITEMS)[number]["key"];
/** A task's plan item, or "none" when no item of the plan delivers it. */
export type ItemRef = PlanItemKey | "none";

/** Where a task comes from. "plan" = new in the infrastructure plan; "added" = added on the page. */
export type TaskSource = "architecture" | "backlog" | "plan" | "added";

/** [low, high] person-weeks. */
type Weeks = [number, number];

export type PlanSeed = {
  /**
   * The task's number — the one the plan and the team refer to it by. It never
   * changes, also when the task moves to another layer.
   */
  num: string;
  /** Stored with what's saved for the task — reword freely, never the id. A backlog task's id is its step 2 entry. */
  id: string;
  source: Exclude<TaskSource, "added">;
  /** For a backlog task: used only when its step 2 entry can't be read. */
  title: string;
  detail?: string;
  wave?: WaveKey;
  item?: PlanItemKey;
  /** Its effort is part of the infrastructure plan's own estimate (not additional work). */
  core?: boolean;
  est?: Partial<Record<RoleKey, Weeks>>;
  dependsOn?: string;
  drives?: string;
  needs?: string;
  /** What else it takes to be ready — or why it isn't needed, or what is unclear. */
  extra?: string;
};

const RISK_TAG = "Risk tag set when a feature enters Ignis";
const FEED = "The feed itself, plus a freshness and empty-result alert";

/**
 * Every task of the plan: the architecture's tasks, the step 2 backlog items a
 * layer answers, and the tasks the infrastructure plan adds. Add a new task at
 * the end of its layer, with the next free number.
 */
export const PLAN_SEEDS: PlanSeed[] = [
  // 1 · Ticket → MR
  { num: "1.1", id: "a1-trigger", source: "architecture", title: "Jira trigger", detail: "A ticket assigned to Ignis and moved to In Progress starts the run." },
  { num: "1.2", id: "a1-runtime", source: "architecture", title: "Ignis runtime on Windmill", detail: "Ingress routing and the SW1–SW6 pipeline." },
  { num: "1.3", id: "a1-newton", source: "architecture", title: "Newton coding session", detail: "Launched by the pipeline; opens a merge request." },
  { num: "1.4", id: "a1-verify", source: "architecture", title: "Verification on every merge request", detail: "CI, contract checks and staging." },
  { num: "1.5", id: "a1-release", source: "architecture", title: "Human review, merge and release", detail: "The merge request is reviewed, merged and shipped." },
  { num: "1.6", id: "a1-status", source: "architecture", title: "Status back to Jira", detail: "Status and outcome are written back to the ticket." },
  {
    num: "1.7", id: "p1-contract", source: "plan", title: "Mobile verification contract",
    detail: "Build, tests, screenshots, and a crash and ANR gate — shared by Android and iOS.",
    wave: "A", item: "9.1", core: true, est: { mobile: [1, 2], web: [1, 1] },
    dependsOn: "4.3 · Web and backend low-risk path (reuses web verification)",
    drives: "How much of web verification can be reused",
    needs: "Reuses web verification",
  },
  {
    num: "1.8", id: "p1-android-verify", source: "plan", title: "Android verification",
    detail: "Android build, emulator UI and instrumented tests, screenshot diffs.",
    wave: "A", item: "9.2", core: true, est: { mobile: [3, 5], web: [1, 1] },
    dependsOn: "1.7 · Mobile verification contract",
    drives: "Existing test coverage per app",
    needs: "A test baseline per app",
  },
  {
    num: "1.9", id: "p1-ios-verify", source: "plan", title: "iOS verification",
    detail: "iOS build, simulator tests, signing and provisioning, screenshot diffs.",
    wave: "A", item: "9.3", core: true, est: { mobile: [3, 5], web: [2, 3] },
    dependsOn: "1.7 · Mobile verification contract",
    drives: "Signing and certificates; macOS runner choice",
    needs: "macOS runners, certificates",
  },
  {
    num: "1.10", id: "p1-rollout", source: "plan", title: "Post-release gates",
    detail: "Staged rollout with automatic halt on crash, ANR or rating drop.",
    wave: "B", item: "9.4", core: true, est: { mobile: [1, 1], web: [1, 2] },
    dependsOn: "1.7 · Mobile verification contract",
    drives: "Reuse of existing rollout gating data",
    needs: "Crash and vitals data",
  },
  {
    num: "1.11", id: "p1-android-release", source: "plan", title: "Android ticket to production",
    detail: "Build, Play Store release, staged rollout with auto-halt.",
    wave: "A", item: "9.5", core: true, est: { mobile: [2.5, 3.5], web: [0.5, 1.5] },
    dependsOn: "1.8 · Android verification, 1.10 · Post-release gates, 4.3 · Web and backend low-risk path",
    drives: "Play Console API and signing; how much of the build step is reused",
    needs: "Play Console API access",
  },
  {
    num: "1.12", id: "p1-ios-release", source: "plan", title: "iOS ticket to production",
    detail: "Build, TestFlight, App Store submission, phased release.",
    wave: "A", item: "9.6", core: true, est: { mobile: [2.5, 4.5], web: [1.5, 2.5] },
    dependsOn: "1.9 · iOS verification, 1.10 · Post-release gates, 4.3 · Web and backend low-risk path",
    drives: "App Store review wait; certificates and macOS runners",
    needs: "App Store Connect API key",
  },

  // 2 · Ideas from product memory
  { num: "2.1", id: "a2-context", source: "architecture", title: "<product>-ignis-context repo for each product", detail: "The product brain: README, changelogs and feedback." },
  { num: "2.2", id: "a2-agent", source: "architecture", title: "Backlog agent on Windmill", detail: "Reads the brain daily or on demand and proposes up to 5 ideas." },
  {
    num: "2.3", id: "a2-controller", source: "architecture", title: "Ignis Controller: ideas & ticket workspace",
    detail: "The backlog snapshot the PM works in. Changes made there reflect on Jira; the PM can also work directly in Jira.",
  },
  { num: "2.4", id: "a2-feedback", source: "architecture", title: "PM like / dislike feedback", detail: "The PM's votes on ideas are saved back into the product brain." },
  {
    num: "2.5", id: "a2-docs", source: "architecture", title: "Docs automation",
    detail: "CI in the context repo diffs shipped code and updates product docs and CHANGELOGs after each release.",
  },
  {
    num: "2.6", id: "blk_dv9tuoexj9zc", source: "backlog", title: "Podpilot",
    wave: "A", est: { web: [2, 2] }, extra: "Infra integration. Needs a description to confirm the scope.",
  },
  { num: "2.7", id: "blk_kf6du2ugvy08", source: "backlog", title: "Product Brain which will know what we built, what to build next and why" },
  { num: "2.8", id: "blk_nxyptahklnhj", source: "backlog", title: "Product brain — full scope based on Ignis' current product brain" },
  {
    num: "2.9", id: "p2-controller-ux", source: "plan", title: "Ignis Controller UX improvements",
    detail: "Improve the Controller's UX for better usability.",
    wave: "A", item: "1b", core: true, est: { web: [2, 4] },
    needs: "Layer placement is an assumption",
  },
  {
    num: "2.10", id: "p2-brain-interface", source: "plan", title: "Brain as an interface",
    detail: "An interface for other agents, on top of the existing product brain.",
    wave: "A", item: "6", core: true, est: { web: [1, 3] },
    drives: "Whether the brain already ingests signals",
    needs: "Read scopes per agent",
  },
  {
    num: "2.11", id: "p2-backlog-generator", source: "plan", title: "Backlog generator agent",
    detail: "Proposes backlog items from product memory.",
    wave: "A", item: "10", core: true, est: { web: [2, 4] },
    dependsOn: "3.1 · Philippe feed, 3.2 · Store feed",
    drives: "Assumes the store ratings, store reviews and Philippe agents are already integrated",
    needs: "Store ratings, store reviews and Philippe agents integrated",
  },

  // 3 · Proof it worked
  {
    num: "3.1", id: "a3-philippe", source: "architecture", title: "Philippe feed into the product brain",
    detail: "DAU and macro usage metrics — the baseline for A/B tests and feature KPIs.",
    wave: "A", est: { web: [1.5, 1.5] }, extra: FEED,
  },
  {
    num: "3.2", id: "a3-stores", source: "architecture", title: "Store feed into the product brain",
    detail: "Ratings, reviews and user comments.",
    wave: "A", est: { web: [1.5, 1.5] }, extra: FEED,
  },
  {
    num: "3.3", id: "a3-abtests", source: "architecture", title: "A/B tests & feature KPIs feed into the product brain",
    detail: "A/B test results, funnels and conversion — the metrics a shipped change moves directly.",
    wave: "C", est: { web: [2, 3] }, extra: "Connector for A/B results and funnels",
  },
  {
    num: "3.4", id: "blk_x0ncjuvakwmp", source: "backlog", title: "Philippe — Analytics Platform + Slack Agent",
    wave: "clarify",
    extra: "Unclear: what Ignis has to build versus what the Philippe owners build. Scope it with them before estimating.",
  },
  { num: "3.5", id: "blk_jmktbcrhcypb", source: "backlog", title: "Adding Mixpanel into Philippe", wave: "after" },
  {
    num: "3.6", id: "blk_di54tbkwfiic", source: "backlog", title: "Insights on demand",
    wave: "A", est: { web: [1, 2] },
    extra: "An insights skill that answers questions from the brain, built after the brain interface (2.10)",
  },
  { num: "3.7", id: "blk_29lbcfpc8l53", source: "backlog", title: "Expanding Philippe brain to new topics", wave: "after" },
  { num: "3.8", id: "blk_yqf1javp7hq5", source: "backlog", title: "Feedback loop from support", wave: "after" },
  {
    num: "3.9", id: "blk_dic3gqm73ddu", source: "backlog", title: "All data we need to prioritise our backlog and support our RICE",
    wave: "A", est: { web: [1, 2] }, extra: "Data model for RICE inputs from the brain",
  },
  {
    num: "3.10", id: "blk_dv0rj5zlsz0m", source: "backlog", title: "Full funnel data visibility for all products",
    wave: "B", est: { web: [3, 5] }, extra: "Data pipeline for funnel metrics per product and dimension",
  },

  // 4 · Risk-tiered review
  {
    num: "4.1", id: "a4-risk", source: "architecture", title: "Risk check in feature planning",
    detail: "Define low vs high risk, and classify every feature before an MR exists.",
    wave: "A", est: { web: [1, 2] },
    extra: "Risk rubric with the PM, classifier at planning, tag written to the ticket (4.2 merged in)",
  },
  {
    num: "4.2", id: "a4-tag", source: "architecture", title: "Risk tag on the Jira ticket",
    detail: "The result of the risk check travels with the ticket.",
    wave: "dropped", extra: "Merged into 4.1",
  },
  {
    num: "4.3", id: "a4-low", source: "architecture", title: "Web and backend low-risk path (revised)",
    detail: "No MR: routes on the risk tag (review or release), with a diff-based risk re-check, a hard floor, and automatic fallback to engineer review.",
    wave: "A", item: "1", core: true, est: { web: [2, 2] },
    dependsOn: "4.1 · Risk check in feature planning (the risk tag)",
    drives: "How strong verification must be before low risk ships unreviewed",
    needs: RISK_TAG,
  },
  {
    num: "4.4", id: "a4-high", source: "architecture", title: "High-risk path: R&D review",
    detail: "An engineer reviews and merges before Release.",
    wave: "dropped", extra: "The existing human review and merge already covers it",
  },
  {
    num: "4.5", id: "p4-android-risk", source: "plan", title: "Android risk routing",
    detail: "Routes on the risk tag: review or release. Android hard floor: permissions, SDKs, targetSdk, data collection.",
    wave: "C", item: "9.5", core: true, est: { mobile: [1.5, 1.5], web: [1.5, 1.5] },
    dependsOn: "1.8 · Android verification, 1.10 · Post-release gates, 4.3 · Web and backend low-risk path",
    needs: RISK_TAG,
  },
  {
    num: "4.6", id: "p4-ios-risk", source: "plan", title: "iOS risk routing",
    detail: "Routes on the risk tag: review or release. iOS hard floor: entitlements, privacy manifest, usage descriptions, SDKs.",
    wave: "C", item: "9.6", core: true, est: { mobile: [2, 2], web: [2, 2] },
    dependsOn: "1.9 · iOS verification, 1.10 · Post-release gates, 4.3 · Web and backend low-risk path",
    needs: RISK_TAG,
  },

  // 5 · Non-code work (3rd-party)
  {
    num: "5.1", id: "a5-dispatch", source: "architecture", title: "Dispatch to 3rd-party services",
    detail: "Outside agents integrations infrastructure: connector contract, Philippe, UGC, freshness and failure reporting.",
    wave: "C", item: "4", core: true, est: { web: [3, 5] },
    dependsOn: "7.6 · On-demand agent runtime",
    drives: "Philippe API maturity",
    needs: "Connector contract, freshness reporting",
  },
  {
    num: "5.2", id: "a5-ugc", source: "architecture", title: "UGC agent from an outside company",
    detail: "Onboard the provider and connect its agent.",
    wave: "C", item: "4", est: { web: [1, 2] }, extra: "Vendor onboarding: API connection and security review",
  },
  {
    num: "5.3", id: "a5-release", source: "architecture", title: "UGC straight to Release",
    detail: "Created assets go to Release, outside the coding loop.",
    wave: "C", est: { web: [1, 1] }, extra: "Marketer sign-off step and disclosure field before release",
  },
  {
    num: "5.4", id: "blk_3sx3960e0zvi", source: "backlog", title: "Creatives generator tool (from banner to UGC & video)",
    wave: "C", item: "4", extra: "Same as the UGC agent (5.2)",
  },

  // 6 · Cross-functional planning
  {
    num: "6.1", id: "a6-design", source: "architecture", title: "Design skill and Designer gate",
    detail: "Validates UX & UI in planning; a designer reviews when needed.",
    wave: "B", item: "5", est: { design: [1, 2] }, extra: "Designer writes the skill content and its eval set",
  },
  {
    num: "6.2", id: "a6-analytics", source: "architecture", title: "Analytics skill and Analyst gate",
    detail: "Validates events & KPIs in planning; an analyst reviews when needed.",
    wave: "B", item: "5", est: { data: [1, 2] }, extra: "Analyst writes the skill content and its eval set",
  },
  {
    num: "6.3", id: "a6-marketing", source: "architecture", title: "Marketing skill and Marketer gate",
    detail: "Validates messaging in planning; a marketer reviews when needed.",
    wave: "B", item: "5", est: { marketing: [1, 2] }, extra: "Marketer writes the skill content and its eval set",
  },
  {
    num: "6.4", id: "a6-aligned", source: "architecture", title: "Validated plan into the Jira ticket",
    detail: "The three gates join, and the aligned plan reaches the ticket before implementation starts.",
    wave: "B", item: "5",
  },
  {
    num: "6.5", id: "blk_h8aqn59z4401", source: "backlog", title: "Agentic Event Tracking Plan",
    wave: "B", item: "5", extra: "Covered by the analytics skill (6.2), written to produce the tracking plan",
  },
  {
    num: "6.6", id: "blk_ohkry4u4q0s6", source: "backlog", title: "Design skills as part of Ignis",
    wave: "B", item: "5", extra: "Covered by the design skill (6.1) on the skills infrastructure",
  },
  {
    num: "6.7", id: "blk_2aqu5s75mdod", source: "backlog", title: "Self events implementation tool",
    wave: "B", item: "5", extra: "Covered by analytics planning (6.2): the tracking plan and other events",
  },
  { num: "6.8", id: "blk_xllpn912r2yl", source: "backlog", title: "Initial infra for marketing brain", wave: "after" },
  { num: "6.9", id: "blk_0feo4xzf5rx4", source: "backlog", title: "Email design skill", wave: "after" },
  { num: "6.10", id: "blk_81wlqy4e1ruu", source: "backlog", title: "Skill shared library for marketing and product", wave: "B", item: "5" },

  // 7 · Platform & infrastructure (continuous)
  {
    num: "7.1", id: "a7-skills", source: "architecture", title: "Dynamic agent skills",
    detail: "Professional skills and gates: add, edit and integrate skills per agent.",
    wave: "B", item: "5", core: true, est: { web: [4, 6] },
    drives: "Editing UI; review workflow before publish",
    needs: "Review before publish",
  },
  {
    num: "7.2", id: "a7-eval", source: "architecture", title: "Continuous Eval",
    detail: "With a web dashboard: harness, datasets per product and skill, pass-rate dashboard.",
    wave: "B", item: "2", core: true, est: { web: [6, 9] },
    dependsOn: "7.6 · On-demand agent runtime",
    drives: "Dataset creation; larger if UI and browser checks of web products are meant",
    needs: "Eval datasets per product",
  },
  {
    num: "7.3", id: "a7-learning", source: "architecture", title: "Code-writing learning loop",
    detail: "MR change requests and product comments are fed back into the coding loop; skill changes are gated by eval.",
    wave: "C", item: "8", core: true, est: { web: [2, 4] },
    dependsOn: "7.2 · Continuous Eval, 7.1 · Dynamic agent skills",
    drives: "Depends on eval and the skill registry",
    needs: "Dynamic skills and eval in place",
  },
  {
    num: "7.4", id: "a7-harness", source: "architecture", title: "Alternative coding harnesses",
    detail: "A swappable harness interface; trial of GitLab Actions and OpenCode alongside Newton, compared by eval.",
    wave: "C", item: "7", core: true, est: { web: [5, 6] },
    dependsOn: "7.2 · Continuous Eval",
    drives: "Needs eval in place to compare fairly",
    needs: "Eval in place",
  },
  {
    num: "7.5", id: "a7-guardrails", source: "architecture", title: "Guardrail enforcement",
    detail: "Mandatory product, architectural, security and isolation guardrails, enforced in verification and before every release.",
    wave: "after",
  },
  {
    num: "7.6", id: "a7-runtime", source: "architecture", title: "On-demand agent runtime",
    detail: "Dynamic multi-agent infrastructure: agent contract, build, deploy, stop, observability. UGC first.",
    wave: "A", item: "3", core: true, est: { web: [7, 10] },
    drives: "Ability to code new agents and connect them to the flow",
    needs: "Agent contract",
  },
  {
    num: "7.7", id: "a7-regulation", source: "architecture", title: "Industry regulation adoption",
    detail: "Privacy, explicit user consent, minor protection, app-store rules and legal standards — adopted once at the platform level, applied to every product.",
    wave: "after",
  },
  {
    num: "7.8", id: "blk_q3km3vtl1jte", source: "backlog", title: "AI first development KPIs dashboard",
    wave: "B", est: { web: [1, 2] }, extra: "KPI definitions, built on the eval dashboard",
  },
];

/* ------------------------------ Calendar view ------------------------------ */

/** Share of an engineer's week that goes into the plan; the rest is review and coordination. */
export const CAPACITY = 0.7;
export const WEEKS_PER_MONTH = 52.14 / 12;

/** How long the infrastructure plan takes, by how the estimate lands and how many engineers work in parallel. */
export const SCENARIOS = [
  { name: "Optimistic", at: "low", engineers: 4 },
  { name: "Expected", at: "mid", engineers: 3.5 },
  { name: "Conservative", at: "high", engineers: 3 },
] as const;

/**
 * The expected-case timeline: who builds which plan item, in what order. One
 * developer per lane; a bar is as long as the midpoint of the item's effort for
 * that lane's role, at CAPACITY.
 */
export const LANES: { label: string; role: RoleKey; items: PlanItemKey[] }[] = [
  { label: "Web · developer 1", role: "web", items: ["3", "2", "7"] },
  { label: "Web · developer 2", role: "web", items: ["6", "1", "10", "1b", "5", "4", "8"] },
  { label: "Mobile · 1 developer", role: "mobile", items: ["9.1", "9.2", "9.3", "9.5", "9.4", "9.6"] },
];

/** What the plan's numbers rest on. */
export const ASSUMPTIONS: string[] = [
  "The effort figures are planning ranges, not team-validated estimates.",
  "The expected case uses the midpoint of the low and high totals.",
  "The calendar view assumes 3 to 4 engineers in parallel, and 30% of capacity lost to review and coordination. The headcount of 3 web and 1 mobile developer is an assumption.",
  "The mobile and web split is an allocation of each item, not a team estimate. Web includes backend and UI work (Controller UX, the eval dashboard).",
  "Non-R&D effort (PM, analysts, design) is not included, beyond the weeks the designer, analyst and marketer need to write their skills.",
  "With one mobile developer, mobile is the bottleneck. Mobile work on 1.8 to 1.12 can only start once the shared verification contract (1.7) exists.",
  "iOS verification (1.9) needs macOS runners, which is a separate infrastructure decision.",
  "Ticket to production for mobile (1.11 Android, 1.12 iOS) has no team estimate. The ranges were not raised for the added risk-tag routing, and may overlap with the verification work in 1.8 and 1.9. iOS releases still wait on App Store review, so the flow there ends at submission and phased release.",
  "The risk tag is set when a feature enters Ignis. Each flow (web and backend, Android, iOS) routes on that tag: low risk goes to release, everything else to review.",
  "Where a backlog task sits is R&D's judgment, following the architecture frames. The two feeds (3.1, 3.2) are pulled into wave A because the backlog generator needs them, and insights on demand (3.6) follows the brain interface. 4.1 and the web no-MR path (4.3) sit in wave A; the A/B feed (3.3) waits for wave C, when shipped features have results to measure. Guardrails (7.5) and regulation adoption (7.7) come after wave C.",
  "The additional work that makes the backlog tasks ready is not on the timeline yet.",
  "Layers 3 and 6 get no new effort from the infrastructure plan itself.",
];
