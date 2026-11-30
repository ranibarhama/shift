/**
 * Phase 2 · 4 · Updated Backlog Tasks & Resources — the task plan: everything it
 * takes to build the architecture from step 3. Three sources, grouped by the
 * architecture's layers (the six Ignis frames, then the continuous platform track):
 *   - tasks that come out of the architecture itself (ARCH_TASKS, below);
 *   - items from the step 2 backlog that a layer answers (BACKLOG_LAYER);
 *   - items added on the page.
 * Every task can be edited on the page: its wording, its layer, a status, a
 * priority, and an estimate — a low and a high number of person-weeks per role.
 * Client-safe (plain data + pure helpers).
 */

import { BUILDING_BLOCKS, type BlockInput } from "./buildingBlocks";
import { IGNIS_LAYERS } from "./ignisFrames";

/** Who the work lands on. Effort is estimated in person-weeks per role. */
export const ROLES = [
  { key: "rnd", label: "R&D" },
  { key: "product", label: "Product" },
  { key: "design", label: "Design" },
  { key: "data", label: "Data & Analytics" },
  { key: "marketing", label: "Marketing" },
  { key: "ops", label: "Ops" },
] as const;

export type RoleKey = (typeof ROLES)[number]["key"];

/** Where a task stands. Stored with the task — rename `label` freely, never `key`. */
export const STATUSES = [
  { key: "todo", label: "Not started" },
  { key: "in_progress", label: "In progress" },
  { key: "blocked", label: "Blocked" },
  { key: "done", label: "Done" },
] as const;

export type StatusKey = (typeof STATUSES)[number]["key"];

/** How much a task matters, most urgent first. A task can also have no priority yet. */
export const PRIORITIES = [
  { key: 0, label: "P0", name: "Critical" },
  { key: 1, label: "P1", name: "High" },
  { key: 2, label: "P2", name: "Medium" },
  { key: 3, label: "P3", name: "Low" },
] as const;

export type Priority = (typeof PRIORITIES)[number]["key"];

export const MAX_WEEKS = 500;
export const MAX_TITLE = 200;
export const MAX_DETAIL = 400;
export const MAX_NEEDS = 400;
export const MAX_NOTES = 600;
/** How many items can be added on the page — a guard, not a target. */
export const MAX_ADDED = 300;
/** Estimates saved before the range existed were in person-days. */
const DAYS_PER_WEEK = 5;

/** A layer of the architecture: 1–6 are the Ignis frames, 7 the platform track. 0 = not tied to a layer. */
export const LAYER_COUNT = IGNIS_LAYERS.length;

export function isLayer(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= LAYER_COUNT;
}

export type ArchTask = {
  /** Stored with what's saved for the task — reword `title` / `detail` freely, never the id. */
  id: string;
  layer: number;
  title: string;
  detail: string;
};

/**
 * What each layer of the architecture needs built — one task per box or path on the
 * diagram, and one per card of the platform track. Add a new task at the end of its
 * layer: tasks are numbered by position, and people refer to them by number.
 */
export const ARCH_TASKS: ArchTask[] = [
  // 1 · Ticket → MR
  {
    id: "a1-trigger",
    layer: 1,
    title: "Jira trigger",
    detail: "A ticket assigned to Ignis and moved to In Progress starts the run.",
  },
  {
    id: "a1-runtime",
    layer: 1,
    title: "Ignis runtime on Windmill",
    detail: "Ingress routing and the SW1–SW6 pipeline.",
  },
  {
    id: "a1-newton",
    layer: 1,
    title: "Newton coding session",
    detail: "Launched by the pipeline; opens a merge request.",
  },
  {
    id: "a1-verify",
    layer: 1,
    title: "Verification on every merge request",
    detail: "CI, contract checks and staging.",
  },
  {
    id: "a1-release",
    layer: 1,
    title: "Human review, merge and release",
    detail: "The merge request is reviewed, merged and shipped.",
  },
  {
    id: "a1-status",
    layer: 1,
    title: "Status back to Jira",
    detail: "Status and outcome are written back to the ticket.",
  },

  // 2 · Ideas from product memory
  {
    id: "a2-context",
    layer: 2,
    title: "<product>-ignis-context repo for each product",
    detail: "The product brain: README, changelogs and feedback.",
  },
  {
    id: "a2-agent",
    layer: 2,
    title: "Backlog agent on Windmill",
    detail: "Reads the brain daily or on demand and proposes up to 5 ideas.",
  },
  {
    id: "a2-controller",
    layer: 2,
    title: "Ignis Controller: ideas & ticket workspace",
    detail: "The backlog snapshot the PM works in. Changes made there reflect on Jira; the PM can also work directly in Jira.",
  },
  {
    id: "a2-feedback",
    layer: 2,
    title: "PM like / dislike feedback",
    detail: "The PM's votes on ideas are saved back into the product brain.",
  },
  {
    id: "a2-docs",
    layer: 2,
    title: "Docs automation",
    detail: "CI in the context repo diffs shipped code and updates product docs and CHANGELOGs after each release.",
  },

  // 3 · Proof it worked
  {
    id: "a3-philippe",
    layer: 3,
    title: "Philippe feed into the product brain",
    detail: "DAU and macro usage metrics — the baseline for A/B tests and feature KPIs.",
  },
  {
    id: "a3-stores",
    layer: 3,
    title: "Store feed into the product brain",
    detail: "Ratings, reviews and user comments.",
  },
  {
    id: "a3-abtests",
    layer: 3,
    title: "A/B tests & feature KPIs feed into the product brain",
    detail: "A/B test results, funnels and conversion — the metrics a shipped change moves directly.",
  },

  // 4 · Risk-tiered review
  {
    id: "a4-risk",
    layer: 4,
    title: "Risk check in feature planning",
    detail: "Define low vs high risk, and classify every feature before an MR exists.",
  },
  {
    id: "a4-tag",
    layer: 4,
    title: "Risk tag on the Jira ticket",
    detail: "The result of the risk check travels with the ticket.",
  },
  {
    id: "a4-low",
    layer: 4,
    title: "Low-risk path: PM merges",
    detail: "After verification the change goes straight to Release.",
  },
  {
    id: "a4-high",
    layer: 4,
    title: "High-risk path: R&D review",
    detail: "An engineer reviews and merges before Release.",
  },

  // 5 · Non-code work (3rd-party)
  {
    id: "a5-dispatch",
    layer: 5,
    title: "Dispatch to 3rd-party services",
    detail: "The Ignis runtime hands non-code work to an outside service.",
  },
  {
    id: "a5-ugc",
    layer: 5,
    title: "UGC agent from an outside company",
    detail: "Onboard the provider and connect its agent.",
  },
  {
    id: "a5-release",
    layer: 5,
    title: "UGC straight to Release",
    detail: "Created assets go to Release, outside the coding loop.",
  },

  // 6 · Cross-functional planning
  {
    id: "a6-design",
    layer: 6,
    title: "Design skill and Designer gate",
    detail: "Validates UX & UI in planning; a designer reviews when needed.",
  },
  {
    id: "a6-analytics",
    layer: 6,
    title: "Analytics skill and Analyst gate",
    detail: "Validates events & KPIs in planning; an analyst reviews when needed.",
  },
  {
    id: "a6-marketing",
    layer: 6,
    title: "Marketing skill and Marketer gate",
    detail: "Validates messaging in planning; a marketer reviews when needed.",
  },
  {
    id: "a6-aligned",
    layer: 6,
    title: "Validated plan into the Jira ticket",
    detail: "The three gates join, and the aligned plan reaches the ticket before implementation starts.",
  },

  // 7 · Platform & infrastructure (continuous)
  {
    id: "a7-skills",
    layer: 7,
    title: "Dynamic agent skills",
    detail: "Add or change skills per agent, configurable during development.",
  },
  {
    id: "a7-eval",
    layer: 7,
    title: "Continuous Eval",
    detail: "Ongoing measurement of Ignis results: quality and pass rates.",
  },
  {
    id: "a7-learning",
    layer: 7,
    title: "Code-writing learning loop",
    detail: "MR change requests and product comments are fed back into the coding loop.",
  },
  {
    id: "a7-harness",
    layer: 7,
    title: "Alternative coding harnesses",
    detail: "Evaluate GitLab Actions and OpenCode alongside Newton.",
  },
  {
    id: "a7-guardrails",
    layer: 7,
    title: "Guardrail enforcement",
    detail: "Mandatory product, architectural, security and isolation guardrails, enforced in verification and before every release.",
  },
  {
    id: "a7-runtime",
    layer: 7,
    title: "On-demand agent runtime",
    detail: "Spin up custom or ad-hoc agents (audits, anomaly triage, release notes, research) with ready access to the product brain.",
  },
  {
    id: "a7-regulation",
    layer: 7,
    title: "Industry regulation adoption",
    detail: "Privacy, explicit user consent, minor protection, app-store rules and legal standards — adopted once at the platform level, applied to every product.",
  },
];

/**
 * Step 2 backlog items (by entry id) → the layer that answers them. An item that
 * isn't listed — one this architecture doesn't answer, or one added after this was
 * written — starts out of the plan. Anyone can move an item on the page; that
 * choice is saved with the task and wins over this default.
 */
export const BACKLOG_LAYER: Record<string, number> = {
  // 2 · Ideas from product memory
  blk_nxyptahklnhj: 2, // Product brain — full scope based on Ignis' current product brain
  blk_kf6du2ugvy08: 2, // Product Brain which will know what we built, what to build next and why
  blk_dv9tuoexj9zc: 2, // Podpilot — where the PM reviews ideas and plans
  // 3 · Proof it worked
  blk_x0ncjuvakwmp: 3, // Philippe — Analytics Platform + Slack Agent
  blk_29lbcfpc8l53: 3, // Expanding Philippe brain to new topics
  blk_jmktbcrhcypb: 3, // Adding Mixpanel into Philippe
  blk_dv0rj5zlsz0m: 3, // Full funnel data visibility for all products
  blk_dic3gqm73ddu: 3, // All data we need to prioritise our backlog and support our RICE
  blk_di54tbkwfiic: 3, // Insights on demand
  blk_yqf1javp7hq5: 3, // Feedback loop from support
  // 5 · Non-code work (3rd-party)
  blk_3sx3960e0zvi: 5, // Creatives generator tool (from banner to UGC & video)
  // 6 · Cross-functional planning
  blk_ohkry4u4q0s6: 6, // Design skills as part of Ignis
  blk_81wlqy4e1ruu: 6, // Skill shared library for marketing and product
  blk_h8aqn59z4401: 6, // Agentic Event Tracking Plan
  blk_2aqu5s75mdod: 6, // Self events implementation tool
  blk_xllpn912r2yl: 6, // Initial infra for marketing brain
  blk_0feo4xzf5rx4: 6, // Email design skill
  // 7 · Platform & infrastructure (continuous)
  blk_q3km3vtl1jte: 7, // AI first development KPIs dashboard
};

/** Person-weeks per role. A role is listed when its high estimate is above zero. */
export type Effort = Partial<Record<RoleKey, number>>;

/** What can be edited on a task. */
export type TaskFields = {
  /** The task's wording. null = as the architecture / the step 2 backlog has it. An added item always has a title. */
  title: string | null;
  detail: string | null;
  /** The layer it sits in (0 = out of the plan). null = where it sits by default. */
  layer: number | null;
  status: StatusKey;
  priority: Priority | null;
  /** The estimate, as a range: low and high person-weeks per role. */
  low: Effort;
  high: Effort;
  /** What the task needs besides people: tools, licences, access, vendors, budget. */
  needs: string;
  notes: string;
};

/** What's saved for a task. */
export type TaskRecord = TaskFields & {
  /** Items added on the page: when, and by whom. */
  createdAt: number | null;
  createdBy: string;
  updatedBy: string;
  updatedAt: number;
};

export type TaskRecords = Record<string, TaskRecord>;

/** What the page sends when saving: only the fields that changed. */
export type TaskPatch = Partial<TaskFields>;

/** A task nobody has touched yet. */
export const BLANK_FIELDS: TaskFields = {
  title: null,
  detail: null,
  layer: null,
  status: "todo",
  priority: null,
  low: {},
  high: {},
  needs: "",
  notes: "",
};

const STATUS_KEYS = new Set<string>(STATUSES.map((s) => s.key));

export function isStatus(v: unknown): v is StatusKey {
  return typeof v === "string" && STATUS_KEYS.has(v);
}

export function isPriority(v: unknown): v is Priority {
  return typeof v === "number" && PRIORITIES.some((p) => p.key === v);
}

/** Items added on the page carry this prefix; the rest are architecture tasks or step 2 entries. */
export const ADDED_PREFIX = "tsk_";

export function isAddedTaskId(id: string): boolean {
  return id.startsWith(ADDED_PREFIX);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A task's whole estimate: low and high person-weeks, all roles together. */
export function taskRange(t: Pick<TaskFields, "low" | "high"> | undefined): { low: number; high: number } {
  if (!t) return { low: 0, high: 0 };
  let low = 0;
  let high = 0;
  for (const r of ROLES) {
    low += t.low[r.key] ?? 0;
    high += t.high[r.key] ?? 0;
  }
  return { low: round2(low), high: round2(high) };
}

/** "3", "2.5" — person-weeks without trailing zeros. */
export function fmtWeeks(n: number): string {
  return String(round2(n));
}

/** "2–3.5", or "2" when low and high agree. Empty when there's no estimate. */
export function fmtRange(low: number, high: number): string {
  if (!(high > 0)) return "";
  return round2(low) === round2(high) ? fmtWeeks(high) : `${fmtWeeks(low)}–${fmtWeeks(high)}`;
}

export type TaskSource = "architecture" | "backlog" | "added";

export type PlanTask = {
  id: string;
  /** "2.3" — layer, then position in it. Empty for items out of the plan. */
  num: string;
  layer: number;
  title: string;
  detail: string;
  source: TaskSource;
  /** Architecture and backlog tasks: the wording before anyone edited it here. */
  original?: { title: string; detail: string };
  /** The step 2 entry behind a backlog task. */
  input?: BlockInput;
};

export type Plan = {
  /** Tasks per layer, in frame order (index 0 = layer 1). */
  layers: PlanTask[][];
  /** Items out of the plan: not tied to a layer, or moved out. */
  loose: PlanTask[];
};

const BLOCK_ORDER = new Map<string, number>(BUILDING_BLOCKS.map((b, i) => [b.key, i]));
const HOME_LAYER = new Map<string, number>(ARCH_TASKS.map((t) => [t.id, t.layer]));

/**
 * The whole plan. In each layer: its own architecture tasks first (so their numbers
 * stay put), then architecture tasks moved in from another layer, the backlog items
 * it answers, and the items added on the page.
 */
export function buildPlan(inputs: BlockInput[], records: TaskRecords): Plan {
  const placed = (id: string, fallback: number) => {
    const moved = records[id]?.layer;
    return isLayer(moved) ? moved : fallback;
  };
  const worded = (id: string, title: string, detail: string) => ({
    title: records[id]?.title ?? title,
    detail: records[id]?.detail ?? detail,
    original: { title, detail },
  });

  const arch: PlanTask[] = ARCH_TASKS.map((t) => ({
    id: t.id,
    num: "",
    layer: placed(t.id, t.layer),
    ...worded(t.id, t.title, t.detail),
    source: "architecture",
  }));

  const backlog: PlanTask[] = inputs
    .filter((e) => e.kind === "missing" || e.kind === "connect")
    .sort(
      (a, b) =>
        (BLOCK_ORDER.get(a.block) ?? 0) - (BLOCK_ORDER.get(b.block) ?? 0) || a.createdAt - b.createdAt
    )
    .map((e) => ({
      id: e.id,
      num: "",
      layer: placed(e.id, BACKLOG_LAYER[e.id] ?? 0),
      ...worded(e.id, e.text, ""),
      source: "backlog",
      input: e,
    }));

  const added: PlanTask[] = Object.entries(records)
    .filter(([id, r]) => isAddedTaskId(id) && !!r.title)
    .sort(([a, x], [b, y]) => (x.createdAt ?? 0) - (y.createdAt ?? 0) || a.localeCompare(b))
    .map(([id, r]) => ({
      id,
      num: "",
      layer: isLayer(r.layer) ? r.layer : 0,
      title: r.title!,
      detail: r.detail ?? "",
      source: "added",
    }));

  const layers = IGNIS_LAYERS.map((_, i) => {
    const n = i + 1;
    const here = (t: PlanTask) => t.layer === n;
    const tasks = [
      ...arch.filter((t) => here(t) && HOME_LAYER.get(t.id) === n),
      ...arch.filter((t) => here(t) && HOME_LAYER.get(t.id) !== n),
      ...backlog.filter(here),
      ...added.filter(here),
    ];
    return tasks.map((t, j) => ({ ...t, num: `${n}.${j + 1}` }));
  });

  return { layers, loose: [...arch, ...backlog, ...added].filter((t) => t.layer === 0) };
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** Person-weeks per role, as sent: every role that has a number, zeros included. */
function parseEffort(raw: unknown, which: string): Parsed<Effort> {
  const out: Effort = {};
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  for (const r of ROLES) {
    const v = src[r.key];
    if (v === undefined || v === null || v === "") continue;
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n) || n < 0 || n > MAX_WEEKS) {
      return { ok: false, error: `${r.label}, ${which}: enter 0–${MAX_WEEKS} person-weeks` };
    }
    out[r.key] = round2(n);
  }
  return { ok: true, value: out };
}

/**
 * Lines the two ends of the range up, role by role: a role with one number gets it
 * on both ends, and a role with no work is dropped.
 */
function pairEffort(low: Effort, high: Effort): Parsed<{ low: Effort; high: Effort }> {
  const out = { low: {} as Effort, high: {} as Effort };
  for (const r of ROLES) {
    const l = low[r.key];
    const h = high[r.key];
    if (l === undefined && h === undefined) continue;
    const lo = l ?? h!;
    const hi = h ?? l!;
    if (hi < lo) return { ok: false, error: `${r.label}: the high estimate is below the low one` };
    if (hi > 0) {
      out.low[r.key] = lo;
      out.high[r.key] = hi;
    }
  }
  return { ok: true, value: out };
}

/**
 * Applies what the page sent on top of what's saved: only the fields that were
 * sent change. Returns an error message when something is off.
 */
export function applyPatch(
  base: TaskFields,
  raw: Record<string, unknown>,
  opts: { titleRequired: boolean }
): Parsed<TaskFields> {
  const next: TaskFields = { ...base };

  if ("title" in raw) {
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (title.length > MAX_TITLE) return { ok: false, error: `keep the title under ${MAX_TITLE} characters` };
    // An empty title on an architecture or backlog task goes back to the original wording.
    next.title = title || null;
  }
  if (opts.titleRequired && !next.title) return { ok: false, error: "give the item a title" };

  if ("detail" in raw) {
    if (raw.detail === null) next.detail = null;
    else {
      const detail = typeof raw.detail === "string" ? raw.detail.trim() : "";
      if (detail.length > MAX_DETAIL) return { ok: false, error: `keep the detail under ${MAX_DETAIL} characters` };
      next.detail = detail;
    }
  }

  if ("layer" in raw) {
    if (raw.layer === null) next.layer = null;
    else if (isLayer(raw.layer)) next.layer = raw.layer;
    else return { ok: false, error: "unknown layer" };
  }

  if ("status" in raw) {
    if (!isStatus(raw.status)) return { ok: false, error: "unknown status" };
    next.status = raw.status;
  }

  if ("priority" in raw) {
    if (raw.priority === null) next.priority = null;
    else if (isPriority(raw.priority)) next.priority = raw.priority;
    else return { ok: false, error: "unknown priority" };
  }

  if ("low" in raw || "high" in raw) {
    const low = "low" in raw ? parseEffort(raw.low, "low") : { ok: true as const, value: base.low };
    if (!low.ok) return low;
    const high = "high" in raw ? parseEffort(raw.high, "high") : { ok: true as const, value: base.high };
    if (!high.ok) return high;
    const pair = pairEffort(low.value, high.value);
    if (!pair.ok) return pair;
    next.low = pair.value.low;
    next.high = pair.value.high;
  }

  if ("needs" in raw) {
    const needs = typeof raw.needs === "string" ? raw.needs.trim() : "";
    if (needs.length > MAX_NEEDS) return { ok: false, error: `keep "what it needs" under ${MAX_NEEDS} characters` };
    next.needs = needs;
  }
  if ("notes" in raw) {
    const notes = typeof raw.notes === "string" ? raw.notes.trim() : "";
    if (notes.length > MAX_NOTES) return { ok: false, error: `keep the notes under ${MAX_NOTES} characters` };
    next.notes = notes;
  }

  return { ok: true, value: next };
}

/**
 * Reads a saved row, whatever version wrote it. Rows from before the range and
 * the status carry person-days per role (`days`) and a `done` flag: the days
 * become the same number of weeks on both ends, and done becomes the status.
 * Anything unreadable falls back to blank rather than dropping the row.
 */
export function readStored(data: Record<string, unknown>): TaskFields {
  const out: TaskFields = { ...BLANK_FIELDS };
  const str = (v: unknown) => (typeof v === "string" ? v : "");

  if (typeof data.title === "string" && data.title.trim()) out.title = data.title.trim().slice(0, MAX_TITLE);
  if (typeof data.detail === "string") out.detail = data.detail.slice(0, MAX_DETAIL);
  if (isLayer(data.layer)) out.layer = data.layer;
  out.status = isStatus(data.status) ? data.status : data.done === true ? "done" : "todo";
  if (isPriority(data.priority)) out.priority = data.priority;
  out.needs = str(data.needs).slice(0, MAX_NEEDS);
  out.notes = str(data.notes).slice(0, MAX_NOTES);

  let low = parseEffort(data.low, "low");
  let high = parseEffort(data.high, "high");
  if (data.days && typeof data.days === "object" && !data.low && !data.high) {
    const weeks: Record<string, number> = {};
    for (const [k, v] of Object.entries(data.days as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v)) weeks[k] = Math.min(v / DAYS_PER_WEEK, MAX_WEEKS);
    }
    low = high = parseEffort(weeks, "estimate");
  }
  const pair = low.ok && high.ok ? pairEffort(low.value, high.value) : null;
  if (pair?.ok) {
    out.low = pair.value.low;
    out.high = pair.value.high;
  }
  return out;
}
