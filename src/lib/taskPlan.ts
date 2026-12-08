/**
 * Phase 2 · 4 · Updated Backlog Tasks & Resources — the task plan: the backlog
 * and the scope of work for building the architecture from step 3.
 *
 * The plan starts from the Ignis infrastructure plan (src/lib/infraPlan.ts):
 * every task has a number, a layer, a wave, an estimate (low and high
 * person-weeks per role) and what it depends on. Every one of those fields can
 * be edited on the page, together with a status and a priority; an edit is saved
 * on top of the plan's value, and a field nobody touched keeps following the plan.
 * Step 2 backlog items the plan doesn't place, and items added on the page, join
 * the same list.
 * Client-safe (plain data + pure helpers).
 */

import { BUILDING_BLOCKS, type BlockInput } from "./buildingBlocks";
import { IGNIS_LAYERS } from "./ignisFrames";
import {
  BUILD_WAVES,
  CAPACITY,
  LANES,
  PLAN_ITEMS,
  PLAN_SEEDS,
  ROLES,
  SCENARIOS,
  WAVES,
  WEEKS_PER_MONTH,
  type ItemRef,
  type PlanItemKey,
  type PlanSeed,
  type RoleKey,
  type TaskSource,
  type WaveKey,
} from "./infraPlan";

export { ASSUMPTIONS, BUILD_WAVES, CAPACITY, PLAN_ITEMS, ROLES, WAVES } from "./infraPlan";
export type { ItemRef, PlanItemKey, RoleKey, TaskSource, WaveKey };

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
/** The short text fields: what it needs, depends on, what drives the range, additional work. */
export const MAX_TEXT = 400;
export const MAX_NOTES = 600;
/** How many items can be added on the page — a guard, not a target. */
export const MAX_ADDED = 300;

/** A layer of the architecture: 1–6 are the Ignis frames, 7 the platform track. 0 = out of the plan. */
export const LAYER_COUNT = IGNIS_LAYERS.length;

export function isLayer(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= LAYER_COUNT;
}

const STATUS_KEYS = new Set<string>(STATUSES.map((s) => s.key));
const WAVE_KEYS = new Set<string>(WAVES.map((w) => w.key));
const ITEM_KEYS = new Set<string>(PLAN_ITEMS.map((i) => i.key));

export function isStatus(v: unknown): v is StatusKey {
  return typeof v === "string" && STATUS_KEYS.has(v);
}

export function isPriority(v: unknown): v is Priority {
  return typeof v === "number" && PRIORITIES.some((p) => p.key === v);
}

export function isWave(v: unknown): v is WaveKey {
  return typeof v === "string" && WAVE_KEYS.has(v);
}

export function isItemRef(v: unknown): v is ItemRef {
  return typeof v === "string" && (v === "none" || ITEM_KEYS.has(v));
}

/** Items added on the page carry this prefix; the rest are plan tasks or step 2 entries. */
export const ADDED_PREFIX = "tsk_";

export function isAddedTaskId(id: string): boolean {
  return id.startsWith(ADDED_PREFIX);
}

/* ------------------------------ Estimates ------------------------------ */

/** Person-weeks per role. A role is listed when its high estimate is above zero. */
export type Effort = Partial<Record<RoleKey, number>>;

/** An estimate as a range: low and high person-weeks per role. */
export type Estimate = { low: Effort; high: Effort };

export type Range = { low: number; high: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** R&D is mobile and web; the other roles are counted apart. */
export const RND_ROLES: RoleKey[] = ROLES.filter((r) => r.rnd).map((r) => r.key);
export const OTHER_ROLES: RoleKey[] = ROLES.filter((r) => !r.rnd).map((r) => r.key);

/** An estimate for some roles, added up. */
export function rangeOf(t: Estimate, roles: readonly RoleKey[]): Range {
  let low = 0;
  let high = 0;
  for (const r of roles) {
    low += t.low[r] ?? 0;
    high += t.high[r] ?? 0;
  }
  return { low: round2(low), high: round2(high) };
}

export function addRanges(...rs: Range[]): Range {
  return { low: round2(rs.reduce((n, r) => n + r.low, 0)), high: round2(rs.reduce((n, r) => n + r.high, 0)) };
}

/** "3", "2.5" — person-weeks without trailing zeros. */
export function fmtWeeks(n: number): string {
  return String(round2(n));
}

/** "2–3.5", or "2" when low and high agree. Empty when there's no estimate. */
export function fmtRange(r: Range): string {
  if (!(r.high > 0)) return "";
  return round2(r.low) === round2(r.high) ? fmtWeeks(r.high) : `${fmtWeeks(r.low)}–${fmtWeeks(r.high)}`;
}

/* ------------------------------ What's saved ------------------------------ */

/**
 * What can be edited on a task. For everything down to `needs`, null means "as
 * the plan has it" — so a field nobody edited keeps following the plan.
 */
export type TaskFields = {
  title: string | null;
  detail: string | null;
  /** The layer it sits in (0 = out of the plan). */
  layer: number | null;
  wave: WaveKey | null;
  /** The infrastructure-plan item that delivers it. */
  item: ItemRef | null;
  /** Its effort is part of the infrastructure plan's own estimate (not additional work). */
  core: boolean | null;
  est: Estimate | null;
  /** What else it takes to be ready — or why it isn't needed, or what is unclear. */
  extra: string | null;
  dependsOn: string | null;
  /** What makes the estimate land low or high. */
  drives: string | null;
  /** What the task needs besides people: tools, licences, access, vendors, data. */
  needs: string | null;
  status: StatusKey;
  priority: Priority | null;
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

/** What the page sends to change a task: only the fields that change. The estimate goes as its two ends. */
export type TaskPatch = Partial<Omit<TaskFields, "est">> & { low?: Effort; high?: Effort };

/** A task nobody has touched yet. */
export const BLANK_FIELDS: TaskFields = {
  title: null,
  detail: null,
  layer: null,
  wave: null,
  item: null,
  core: null,
  est: null,
  extra: null,
  dependsOn: null,
  drives: null,
  needs: null,
  status: "todo",
  priority: null,
  notes: "",
};

/** The fields that have a value in the plan, with that value. */
export type TaskDefaults = {
  title: string;
  detail: string;
  layer: number;
  wave: WaveKey;
  item: ItemRef;
  core: boolean;
  low: Effort;
  high: Effort;
  extra: string;
  dependsOn: string;
  drives: string;
  needs: string;
};

/** A task the plan says nothing about: a step 2 item it doesn't place, or one added on the page. */
export const BLANK_DEFAULTS: TaskDefaults = {
  title: "",
  detail: "",
  layer: 0,
  wave: "none",
  item: "none",
  core: false,
  low: {},
  high: {},
  extra: "",
  dependsOn: "",
  drives: "",
  needs: "",
};

const SEEDS = new Map<string, PlanSeed>(PLAN_SEEDS.map((s) => [s.id, s]));

export function planSeed(id: string): PlanSeed | undefined {
  return SEEDS.get(id);
}

const layerOfNum = (num: string) => Number(num.split(".")[0]);

/** What the plan says about one of its tasks. `inputText` is the step 2 entry behind a backlog task. */
export function seedDefaults(seed: PlanSeed, inputText?: string): TaskDefaults {
  const low: Effort = {};
  const high: Effort = {};
  for (const r of ROLES) {
    const w = seed.est?.[r.key];
    if (w && w[1] > 0) {
      low[r.key] = w[0];
      high[r.key] = w[1];
    }
  }
  return {
    title: inputText ?? seed.title,
    detail: seed.detail ?? "",
    layer: layerOfNum(seed.num),
    wave: seed.wave ?? "none",
    item: seed.item ?? "none",
    core: seed.core ?? false,
    low,
    high,
    extra: seed.extra ?? "",
    dependsOn: seed.dependsOn ?? "",
    drives: seed.drives ?? "",
    needs: seed.needs ?? "",
  };
}

/* ------------------------------ The plan ------------------------------ */

/** A task as the page shows it: the plan's values with the saved edits on top. */
export type PlanTask = TaskDefaults & {
  id: string;
  /** "2.3" — its stable number. Empty for items out of the plan that never had one. */
  num: string;
  source: TaskSource;
  status: StatusKey;
  priority: Priority | null;
  notes: string;
  /** What the plan says about it, before any edit made here. null for an item added on the page. */
  plan: TaskDefaults | null;
  /** The step 2 entry behind a backlog task. */
  input?: BlockInput;
  createdBy: string;
  updatedBy: string;
  updatedAt: number;
};

export type Plan = {
  /** The tasks in a layer, by number. */
  tasks: PlanTask[];
  /** Items out of the plan: not tied to a layer, or moved out. */
  loose: PlanTask[];
};

const BLOCK_ORDER = new Map<string, number>(BUILDING_BLOCKS.map((b, i) => [b.key, i]));

/** The highest number the plan uses in each layer; tasks that join later count on from there. */
const LAST_NUM: number[] = IGNIS_LAYERS.map((_, i) =>
  Math.max(0, ...PLAN_SEEDS.filter((s) => layerOfNum(s.num) === i + 1).map((s) => Number(s.num.split(".")[1])))
);

function byNum(a: PlanTask, b: PlanTask): number {
  const [al, ai] = a.num.split(".").map(Number);
  const [bl, bi] = b.num.split(".").map(Number);
  return al - bl || ai - bi;
}

function resolve(
  id: string,
  source: TaskSource,
  d: TaskDefaults,
  r: TaskRecord | undefined,
  more: Pick<PlanTask, "num" | "plan" | "input">
): PlanTask {
  return {
    id,
    source,
    ...more,
    title: r?.title ?? d.title,
    detail: r?.detail ?? d.detail,
    layer: isLayer(r?.layer) ? r.layer : d.layer,
    wave: r?.wave ?? d.wave,
    item: r?.item ?? d.item,
    core: r?.core ?? d.core,
    low: r?.est?.low ?? d.low,
    high: r?.est?.high ?? d.high,
    extra: r?.extra ?? d.extra,
    dependsOn: r?.dependsOn ?? d.dependsOn,
    drives: r?.drives ?? d.drives,
    needs: r?.needs ?? d.needs,
    status: r?.status ?? "todo",
    priority: r?.priority ?? null,
    notes: r?.notes ?? "",
    createdBy: r?.createdBy ?? "",
    updatedBy: r?.updatedBy ?? "",
    updatedAt: r?.updatedAt ?? 0,
  };
}

/**
 * The whole plan. A plan task keeps its number wherever it moves; a step 2 item
 * moved into a layer, or an item added on the page, takes the next number after
 * the plan's own in that layer.
 */
export function buildPlan(inputs: BlockInput[], records: TaskRecords): Plan {
  const entries = new Map(inputs.map((e) => [e.id, e]));

  const planned = PLAN_SEEDS.map((seed) => {
    const input = seed.source === "backlog" ? entries.get(seed.id) : undefined;
    const d = seedDefaults(seed, input?.text);
    return resolve(seed.id, seed.source, d, records[seed.id], { num: seed.num, plan: d, input });
  });

  const unplaced = inputs
    .filter((e) => (e.kind === "missing" || e.kind === "connect") && !SEEDS.has(e.id))
    .sort(
      (a, b) =>
        (BLOCK_ORDER.get(a.block) ?? 0) - (BLOCK_ORDER.get(b.block) ?? 0) || a.createdAt - b.createdAt
    )
    .map((e) => {
      const d = { ...BLANK_DEFAULTS, title: e.text };
      return resolve(e.id, "backlog", d, records[e.id], { num: "", plan: d, input: e });
    });

  const added = Object.entries(records)
    .filter(([id, r]) => isAddedTaskId(id) && !!r.title)
    .sort(([a, x], [b, y]) => (x.createdAt ?? 0) - (y.createdAt ?? 0) || a.localeCompare(b))
    .map(([id, r]) => resolve(id, "added", BLANK_DEFAULTS, r, { num: "", plan: null }));

  const next = [...LAST_NUM];
  const joined = [...unplaced, ...added].map((t) =>
    t.layer > 0 ? { ...t, num: `${t.layer}.${++next[t.layer - 1]}` } : t
  );

  const all = [...planned, ...joined];
  return {
    tasks: all.filter((t) => t.layer > 0).sort(byNum),
    loose: all.filter((t) => t.layer === 0),
  };
}

/* ------------------------------ Adding up ------------------------------ */

/** A task marked "Not needed" keeps its place on the list, and its effort stays out of every total. */
export const counts = (t: PlanTask) => t.wave !== "dropped";

/** A group's (or the whole plan's) numbers. Effort is the plan's scope, whatever is already done. */
export function summarize(tasks: PlanTask[]) {
  const counted = tasks.filter(counts);
  const sum = (list: PlanTask[], roles: readonly RoleKey[]) => addRanges(...list.map((t) => rangeOf(t, roles)));
  const count = (s: StatusKey) => tasks.filter((t) => t.status === s).length;
  return {
    tasks: tasks.length,
    done: count("done"),
    inProgress: count("in_progress"),
    blocked: count("blocked"),
    mobile: sum(counted, ["mobile"]),
    web: sum(counted, ["web"]),
    /** Mobile + web. */
    rnd: sum(counted, RND_ROLES),
    /** The R&D effort that is the infrastructure plan's own estimate… */
    core: sum(counted.filter((t) => t.core), RND_ROLES),
    /** …and the R&D effort that is additional work. */
    extra: sum(counted.filter((t) => !t.core), RND_ROLES),
    other: sum(counted, OTHER_ROLES),
    /** R&D effort on the tasks that aren't done yet. */
    left: sum(counted.filter((t) => t.status !== "done"), RND_ROLES),
    byRole: Object.fromEntries(ROLES.map((r) => [r.key, sum(counted, [r.key])])) as Record<RoleKey, Range>,
  };
}

export type Summary = ReturnType<typeof summarize>;

/** How long the infrastructure plan takes, per scenario: effort, engineers in parallel, calendar months. */
export function scenarios(core: Range) {
  return SCENARIOS.map((s) => {
    const effort = s.at === "low" ? core.low : s.at === "high" ? core.high : (core.low + core.high) / 2;
    return {
      name: s.name,
      at: s.at,
      effort: round2(effort),
      engineers: s.engineers,
      months: effort / (s.engineers * CAPACITY) / WEEKS_PER_MONTH,
    };
  });
}

/** "7.1 · 6.1–6.7 · 6.10" — task numbers, with runs inside a layer folded. */
export function foldNums(nums: string[]): string {
  const sorted = nums
    .filter(Boolean)
    .map((n) => n.split(".").map(Number) as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1][0] === sorted[i][0] && sorted[j + 1][1] === sorted[j][1] + 1) j++;
    const [layer, from] = sorted[i];
    out.push(j > i ? `${layer}.${from}–${layer}.${sorted[j][1]}` : `${layer}.${from}`);
    i = j + 1;
  }
  return out.join(" · ");
}

export type Bar = {
  item: PlanItemKey;
  name: string;
  /** Calendar weeks from the start of the plan. */
  start: number;
  end: number;
  /** The bar, cut by the wave each part of the work belongs to. */
  parts: { wave: WaveKey; weeks: number }[];
  /** The lane role's effort behind the bar. */
  effort: Range;
  /** The tasks whose effort is in the bar, as folded numbers. */
  tasks: string;
};

export type Timeline = {
  lanes: { label: string; bars: Bar[] }[];
  /** The calendar week the longest lane ends. */
  finish: number;
  /** Infrastructure-plan effort that no lane carries: an item's work for the other role. */
  offLane: Range;
};

const WAVE_ORDER = new Map<WaveKey, number>(WAVES.map((w, i) => [w.key, i]));

/**
 * The expected-case timeline: one bar per plan item, in the lane and order the
 * plan gives it, one developer per lane. A bar is as long as the midpoint of the
 * item's effort for the lane's role, at CAPACITY. It counts the infrastructure
 * plan's own estimate — additional work isn't scheduled.
 */
export function timeline(tasks: PlanTask[]): Timeline {
  const core = tasks.filter((t) => counts(t) && t.core);
  let finish = 0;
  let onLane: Range = { low: 0, high: 0 };
  const lanes = LANES.map((lane) => {
    let at = 0;
    const bars: Bar[] = [];
    for (const key of lane.items) {
      const mine = core.filter((t) => t.item === key && (t.high[lane.role] ?? 0) > 0);
      const effort = addRanges(...mine.map((t) => rangeOf(t, [lane.role])));
      const weeksOf = (r: Range) => (r.low + r.high) / 2 / CAPACITY;
      if (!(weeksOf(effort) > 0)) continue;
      const parts = [...new Set(mine.map((t) => t.wave))]
        .sort((a, b) => WAVE_ORDER.get(a)! - WAVE_ORDER.get(b)!)
        .map((wave) => ({
          wave,
          weeks: weeksOf(addRanges(...mine.filter((t) => t.wave === wave).map((t) => rangeOf(t, [lane.role])))),
        }));
      bars.push({
        item: key,
        name: PLAN_ITEMS.find((i) => i.key === key)!.name,
        start: at,
        end: at + weeksOf(effort),
        parts,
        effort,
        tasks: foldNums(mine.map((t) => t.num)),
      });
      at += weeksOf(effort);
      onLane = addRanges(onLane, effort);
    }
    finish = Math.max(finish, at);
    return { label: lane.label, bars };
  });
  const all = addRanges(...core.map((t) => rangeOf(t, RND_ROLES)));
  return {
    lanes,
    finish,
    offLane: { low: round2(Math.max(0, all.low - onLane.low)), high: round2(Math.max(0, all.high - onLane.high)) },
  };
}

/* ------------------------------ Saving ------------------------------ */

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
function pairEffort(low: Effort, high: Effort): Parsed<Estimate> {
  const out: Estimate = { low: {}, high: {} };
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

const sameEstimate = (a: Estimate, b: Estimate) =>
  ROLES.every((r) => (a.low[r.key] ?? 0) === (b.low[r.key] ?? 0) && (a.high[r.key] ?? 0) === (b.high[r.key] ?? 0));

const TEXT_FIELDS = [
  ["extra", "the additional work"],
  ["dependsOn", `"depends on"`],
  ["drives", `"what drives the range"`],
  ["needs", `"what it needs"`],
] as const;

/**
 * Applies what the page sent on top of what's saved: only the fields that were
 * sent change. A value equal to the plan's is saved as "follow the plan" (null).
 * Returns an error message when something is off.
 */
export function applyPatch(
  base: TaskFields,
  raw: Record<string, unknown>,
  d: TaskDefaults,
  opts: { titleRequired: boolean }
): Parsed<TaskFields> {
  const next: TaskFields = { ...base };

  if ("title" in raw) {
    const title = typeof raw.title === "string" ? raw.title.replace(/\s+/g, " ").trim() : "";
    if (title.length > MAX_TITLE) return { ok: false, error: `keep the title under ${MAX_TITLE} characters` };
    // An empty title on a plan or backlog task goes back to the plan's wording.
    next.title = title && title !== d.title.replace(/\s+/g, " ").trim() ? title : null;
  }
  if (opts.titleRequired && !next.title) return { ok: false, error: "give the item a title" };

  if ("detail" in raw) {
    const detail = typeof raw.detail === "string" ? raw.detail.trim() : null;
    if (detail && detail.length > MAX_DETAIL) return { ok: false, error: `keep the detail under ${MAX_DETAIL} characters` };
    next.detail = detail === null || detail === d.detail ? null : detail;
  }

  if ("layer" in raw) {
    if (raw.layer === null) next.layer = null;
    else if (isLayer(raw.layer)) next.layer = raw.layer === d.layer ? null : raw.layer;
    else return { ok: false, error: "unknown layer" };
  }

  if ("wave" in raw) {
    if (raw.wave === null) next.wave = null;
    else if (isWave(raw.wave)) next.wave = raw.wave === d.wave ? null : raw.wave;
    else return { ok: false, error: "unknown wave" };
  }

  if ("item" in raw) {
    if (raw.item === null) next.item = null;
    else if (isItemRef(raw.item)) next.item = raw.item === d.item ? null : raw.item;
    else return { ok: false, error: "unknown plan item" };
  }

  if ("core" in raw) {
    if (raw.core === null) next.core = null;
    else if (typeof raw.core === "boolean") next.core = raw.core === d.core ? null : raw.core;
    else return { ok: false, error: "say whether the effort is part of the infrastructure plan" };
  }

  if ("low" in raw || "high" in raw) {
    const from = base.est ?? d;
    const low = "low" in raw ? parseEffort(raw.low, "low") : { ok: true as const, value: from.low };
    if (!low.ok) return low;
    const high = "high" in raw ? parseEffort(raw.high, "high") : { ok: true as const, value: from.high };
    if (!high.ok) return high;
    const pair = pairEffort(low.value, high.value);
    if (!pair.ok) return pair;
    next.est = sameEstimate(pair.value, d) ? null : pair.value;
  }

  for (const [key, name] of TEXT_FIELDS) {
    if (!(key in raw)) continue;
    const text = typeof raw[key] === "string" ? (raw[key] as string).trim() : null;
    if (text && text.length > MAX_TEXT) return { ok: false, error: `keep ${name} under ${MAX_TEXT} characters` };
    next[key] = text === null || text === d[key] ? null : text;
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

  if ("notes" in raw) {
    const notes = typeof raw.notes === "string" ? raw.notes.trim() : "";
    if (notes.length > MAX_NOTES) return { ok: false, error: `keep the notes under ${MAX_NOTES} characters` };
    next.notes = notes;
  }

  return { ok: true, value: next };
}

/** The version the page writes. Rows without it were saved before the infrastructure plan came in. */
export const STORED_VERSION = 2;

/**
 * Reads a saved row, whatever version wrote it. Rows from before the plan keep
 * their wording, layer, status, priority and notes; their estimate (person-weeks
 * of "R&D", or person-days before that) is left behind, because the plan
 * re-estimates every task as mobile and web. Anything unreadable falls back to
 * "follow the plan" rather than dropping the row.
 */
export function readStored(data: Record<string, unknown>): TaskFields {
  const out: TaskFields = { ...BLANK_FIELDS };
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : null);

  if (typeof data.title === "string" && data.title.trim()) out.title = data.title.trim().slice(0, MAX_TITLE);
  out.detail = text(data.detail, MAX_DETAIL);
  if (isLayer(data.layer)) out.layer = data.layer;
  out.status = isStatus(data.status) ? data.status : data.done === true ? "done" : "todo";
  if (isPriority(data.priority)) out.priority = data.priority;
  out.notes = text(data.notes, MAX_NOTES) ?? "";

  if (data.v !== STORED_VERSION) {
    // Before the plan, "what it needs" was "" until someone filled it in.
    out.needs = text(data.needs, MAX_TEXT) || null;
    return out;
  }

  if (isWave(data.wave)) out.wave = data.wave;
  if (isItemRef(data.item)) out.item = data.item;
  if (typeof data.core === "boolean") out.core = data.core;
  for (const [key] of TEXT_FIELDS) out[key] = text(data[key], MAX_TEXT);

  const est = data.est && typeof data.est === "object" ? (data.est as Record<string, unknown>) : null;
  if (est) {
    const low = parseEffort(est.low, "low");
    const high = parseEffort(est.high, "high");
    const pair = low.ok && high.ok ? pairEffort(low.value, high.value) : null;
    if (pair?.ok) out.est = pair.value;
  }
  return out;
}
