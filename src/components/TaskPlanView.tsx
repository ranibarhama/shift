"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { blockDef, isBlockKey, type BlockInput } from "@/lib/buildingBlocks";
import { IGNIS_LAYERS } from "@/lib/ignisFrames";
import {
  BLANK_FIELDS,
  MAX_DETAIL,
  MAX_NOTES,
  MAX_TEXT,
  MAX_TITLE,
  MAX_WEEKS,
  OTHER_ROLES,
  PLAN_ITEMS,
  PRIORITIES,
  RND_ROLES,
  ROLES,
  STATUSES,
  WAVES,
  buildPlan,
  fmtRange,
  fmtWeeks,
  rangeOf,
  scenarios,
  summarize,
  type Effort,
  type ItemRef,
  type PlanTask,
  type Priority,
  type RoleKey,
  type StatusKey,
  type Summary,
  type TaskDefaults,
  type TaskPatch,
  type TaskRecord,
  type TaskRecords,
  type TaskSource,
  type WaveKey,
} from "@/lib/taskPlan";
import { Assumptions, TimelineView, WavesAndEffort } from "./TaskPlanSummary";
import { LayerBadge, TAG, itemName, layerName, plural, waveDef } from "./taskPlanUi";

/* -----------------------------------------------------------------------------
 * Phase 2 · 4 · Updated Backlog Tasks & Resources — the backlog and the scope of
 * work, from the Ignis infrastructure plan: every task with its wave, its plan
 * item and a low–high estimate in person-weeks per role. Every field can be
 * edited, a task has a status and a priority, and items can be added. The
 * summaries (waves, plan items, layers, the calendar) are added up from the
 * tasks, so they follow every edit.
 * -------------------------------------------------------------------------- */

const POLL_MS = 15_000;
/** The name picked on Gaps and Connections — recorded as who last edited a task. */
const MEMBER_KEY = "shift_member";

type View = "tasks" | "summary" | "timeline" | "assumptions";
type GroupBy = "wave" | "layer" | "item" | "priority";
type SourceFilter = "all" | TaskSource;
type WaveFilter = "all" | WaveKey;
type StatusFilter = "all" | StatusKey;
/** "none" = tasks with no priority yet; otherwise the priority's number as text. */
type PriorityFilter = "all" | "none" | `${Priority}`;
/** Where a task's R&D effort counts: the infrastructure plan's own estimate, additional work, or nowhere yet. */
type EffortFilter = "all" | "core" | "extra" | "none";

const VIEW_LABEL: Record<View, string> = {
  tasks: "Tasks",
  summary: "Waves and effort",
  timeline: "Timeline",
  assumptions: "Assumptions",
};
const GROUP_LABEL: Record<GroupBy, string> = { wave: "Wave", layer: "Layer", item: "Plan item", priority: "Priority" };
const SOURCE_LABEL: Record<TaskSource, string> = {
  architecture: "Architecture",
  backlog: "Backlog",
  plan: "New in the plan",
  added: "Added",
};

const BLANK_RECORD: TaskRecord = { ...BLANK_FIELDS, createdAt: null, createdBy: "", updatedBy: "", updatedAt: 0 };

const statusLabel = (s: StatusKey) => STATUSES.find((x) => x.key === s)!.label;
const priorityText = (p: Priority | null) => {
  const d = PRIORITIES.find((x) => x.key === p);
  return d ? `${d.label} · ${d.name}` : "No priority";
};
const itemText = (i: ItemRef) => (i === "none" ? "No plan item" : `${i} · ${itemName(i)}`);
const rnd = (t: PlanTask) => rangeOf(t, RND_ROLES);

/** The fields a task takes from the plan — the ones "Back to the plan's values" restores. */
const PLAN_FIELDS = ["title", "detail", "layer", "wave", "item", "core", "extra", "dependsOn", "drives", "needs"] as const;

const sameEffort = (a: Effort, b: Effort) => ROLES.every((r) => (a[r.key] ?? 0) === (b[r.key] ?? 0));

/** Has anyone changed what the plan says about this task? */
function edited(t: PlanTask): boolean {
  const p = t.plan;
  if (!p) return false;
  return PLAN_FIELDS.some((k) => t[k] !== p[k]) || !sameEffort(t.low, p.low) || !sameEffort(t.high, p.high);
}

function memberName(): string {
  try {
    return localStorage.getItem(MEMBER_KEY) ?? "";
  } catch {
    return ""; // no name on record
  }
}

/** "12 tasks · 3 done · 40–63 R&D person-weeks · 3–6 other roles" */
function summaryLine(s: Summary) {
  return [
    plural(s.tasks, "task"),
    s.tasks > 0 && s.done === s.tasks ? "all done" : s.done ? `${s.done} done` : "",
    s.rnd.high > 0 ? `${fmtRange(s.rnd)} R&D person-weeks` : "",
    s.other.high > 0 ? `${fmtRange(s.other)} other roles` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A new item starts in this layer and wave. */
type Start = { layer: number; wave: WaveKey };
type Panel = { id: string } | { start: Start };

type Group = {
  key: string;
  title: React.ReactNode;
  note: string;
  /** Every task of the group, whatever the filters show. */
  tasks: PlanTask[];
  /** Where "+ Add item" on the group puts a new item. */
  start?: Start;
  /** Stays on the list while empty, so it can be added to. */
  keep?: boolean;
};

/* ============================== View ============================== */

export default function TaskPlanView({
  initialInputs,
  initialRecords,
}: {
  initialInputs: BlockInput[];
  initialRecords: TaskRecords;
}) {
  const [inputs, setInputs] = useState<BlockInput[]>(initialInputs);
  const [records, setRecords] = useState<TaskRecords>(initialRecords);
  const [view, setView] = useState<View>("tasks");
  const [groupBy, setGroupBy] = useState<GroupBy>("wave");
  const [source, setSource] = useState<SourceFilter>("all");
  const [wave, setWave] = useState<WaveFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [priority, setPriority] = useState<PriorityFilter>("all");
  const [effort, setEffort] = useState<EffortFilter>("all");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const recordsRef = useRef(records);
  const lastSave = useRef(0);
  const saving = useRef(0);
  /** The last save under way per task: saves to one task go one after the other. */
  const inLine = useRef(new Map<string, Promise<unknown>>());

  useEffect(() => {
    recordsRef.current = records;
  });

  // Keep up with the team: new backlog items, and what others edit, add or cost.
  useEffect(() => {
    const load = async () => {
      const started = Date.now();
      try {
        const [a, b] = await Promise.all([
          fetch("/api/building-blocks", { cache: "no-store" }),
          fetch("/api/plan-tasks", { cache: "no-store" }),
        ]);
        if (a.ok) setInputs(((await a.json()) as { inputs: BlockInput[] }).inputs);
        // A save made while this was loading is newer than what it brings back.
        if (b.ok && saving.current === 0 && started > lastSave.current) {
          setRecords(((await b.json()) as { tasks: TaskRecords }).tasks);
        }
      } catch {
        /* keep the current view */
      }
    };
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", load);
    };
  }, []);

  /** One request to the plan's API. Returns the answer, or an error message. */
  const send = useCallback(async <T,>(path: string, method: string, body?: object): Promise<T | string> => {
    saving.current += 1;
    try {
      const r = await fetch(path, {
        method,
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify({ ...body, member: memberName() }) : undefined,
      });
      const j = (await r.json().catch(() => ({}))) as T & { error?: string };
      if (!r.ok) return j.error ?? "Couldn't save — try again.";
      return j;
    } catch {
      return "Couldn't save — check your connection and try again.";
    } finally {
      saving.current -= 1;
      lastSave.current = Date.now();
    }
  }, []);

  /**
   * Changes a task: only the fields given. `now` shows the change at once (the
   * selects on the list) and takes it back if the save fails. Returns an error
   * message, or null when saved.
   */
  const patch = useCallback(
    async (id: string, value: TaskPatch, now = false): Promise<string | null> => {
      const before = recordsRef.current[id];
      if (now) {
        // The selects on the list only send fields that are saved as they are sent.
        const { low: _low, high: _high, ...fields } = value;
        setRecords((m) => ({ ...m, [id]: { ...BLANK_RECORD, ...m[id], ...fields } }));
      }
      // The server merges a change into what's saved, so two changes to one task
      // (priority, then status) mustn't overlap: the second would undo the first.
      const turn = (inLine.current.get(id) ?? Promise.resolve()).then(() =>
        send<{ task: TaskRecord }>(`/api/plan-tasks/${encodeURIComponent(id)}`, "PATCH", value)
      );
      inLine.current.set(id, turn);
      const res = await turn;
      if (inLine.current.get(id) === turn) inLine.current.delete(id);
      if (typeof res === "string") {
        if (now) {
          setRecords((m) => {
            const next = { ...m };
            if (before) next[id] = before;
            else delete next[id];
            return next;
          });
        }
        return res;
      }
      setRecords((m) => ({ ...m, [id]: res.task }));
      return null;
    },
    [send]
  );

  const create = useCallback(
    async (value: TaskPatch): Promise<string | null> => {
      const res = await send<{ id: string; task: TaskRecord }>("/api/plan-tasks", "POST", value);
      if (typeof res === "string") return res;
      setRecords((m) => ({ ...m, [res.id]: res.task }));
      return null;
    },
    [send]
  );

  const remove = useCallback(
    async (id: string): Promise<string | null> => {
      const res = await send<{ ok: true }>(`/api/plan-tasks/${encodeURIComponent(id)}`, "DELETE");
      if (typeof res === "string") return res;
      setRecords((m) => {
        const next = { ...m };
        delete next[id];
        return next;
      });
      return null;
    },
    [send]
  );

  /** A change made right on the list: shown at once, and reported if it didn't save. */
  const quick = useCallback(
    async (id: string, value: TaskPatch) => {
      setNotice(null);
      const err = await patch(id, value, true);
      if (err) setNotice(err);
    },
    [patch]
  );

  const plan = useMemo(() => buildPlan(inputs, records), [inputs, records]);
  const all = plan.tasks;
  const total = useMemo(() => summarize(all), [all]);
  const open = panel && "id" in panel ? ([...all, ...plan.loose].find((t) => t.id === panel.id) ?? null) : null;

  const shown = (t: PlanTask) => {
    if (source !== "all" && t.source !== source) return false;
    if (wave !== "all" && t.wave !== wave) return false;
    if (status !== "all" && t.status !== status) return false;
    if (priority !== "all" && String(t.priority ?? "none") !== priority) return false;
    if (effort === "all") return true;
    const has = rnd(t).high > 0;
    return effort === "none" ? !has : has && t.core === (effort === "core");
  };
  const filtered = source !== "all" || wave !== "all" || status !== "all" || priority !== "all" || effort !== "all";
  const shownCount = all.filter(shown).length;

  const groups: Group[] =
    groupBy === "wave"
      ? WAVES.map((w) => ({
          key: w.key,
          title: w.label,
          note: w.name,
          tasks: all.filter((t) => t.wave === w.key),
          start: { layer: 1, wave: w.key },
        }))
      : groupBy === "layer"
        ? IGNIS_LAYERS.map((f, i) => ({
            key: String(i + 1),
            title: (
              <>
                <LayerBadge n={i + 1} />
                {f.name}
              </>
            ),
            note: `Unlocks: ${f.unlock}`,
            tasks: all.filter((t) => t.layer === i + 1),
            start: { layer: i + 1, wave: "none" },
            keep: true,
          }))
        : groupBy === "item"
          ? [...PLAN_ITEMS.map((i) => i.key), "none" as const].map((key) => ({
              key,
              title: itemText(key),
              note: key === "none" ? "Tasks no item of the infrastructure plan delivers." : "",
              tasks: all.filter((t) => t.item === key),
            }))
          : [...PRIORITIES.map((p) => p.key), null].map((p) => ({
              key: String(p),
              title: priorityText(p),
              note: p === null ? "Give these a priority to rank them." : "",
              tasks: all.filter((t) => t.priority === p),
            }));

  function exportCsv() {
    const cell = (v: string) => {
      const safe = /^[=+\-@]/.test(v) ? `'${v}` : v; // no spreadsheet formulas
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = [
      [
        "#",
        "Layer",
        "Task",
        "Detail",
        "From",
        "Stage",
        "Added by",
        "Wave",
        "Plan item",
        "Effort counts as",
        "Priority",
        "Status",
        ...ROLES.flatMap((r) => [`${r.label} · low (person-weeks)`, `${r.label} · high (person-weeks)`]),
        "R&D · low (person-weeks)",
        "R&D · high (person-weeks)",
        "Additional work to be ready",
        "Depends on",
        "What drives the range",
        "What it needs",
        "Notes",
      ],
      ...all.map((t) => {
        const range = rnd(t);
        return [
          t.num,
          `${t.layer} · ${layerName(t.layer)}`,
          t.title,
          t.detail,
          SOURCE_LABEL[t.source],
          t.input ? (blockDef(t.input.block)?.label ?? "") : "",
          t.input?.member ?? t.createdBy,
          waveDef(t.wave).label,
          t.item === "none" ? "" : itemText(t.item),
          range.high > 0 ? (t.core ? "Infrastructure plan" : "Additional work") : "",
          t.priority === null ? "" : priorityText(t.priority),
          statusLabel(t.status),
          ...ROLES.flatMap((role) =>
            t.high[role.key] ? [fmtWeeks(t.low[role.key] ?? 0), fmtWeeks(t.high[role.key]!)] : ["", ""]
          ),
          range.high > 0 ? fmtWeeks(range.low) : "",
          range.high > 0 ? fmtWeeks(range.high) : "",
          t.extra,
          t.dependsOn,
          t.drives,
          t.needs,
          t.notes,
        ];
      }),
    ];
    const csv = rows.map((r) => r.map(cell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "shift-phase2-task-plan.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const cases = scenarios(total.core);
  const months = (at: "low" | "mid" | "high") => cases.find((c) => c.at === at)!.months.toFixed(1);
  const others = ROLES.filter((r) => !r.rnd && total.byRole[r.key].high > 0).map((r) => r.label.toLowerCase());
  const tiles = [
    {
      label: "R&D effort · person-weeks",
      value: fmtRange(total.rnd) || "0",
      sub: [
        `${fmtRange(total.core) || "0"} infrastructure plan + ${fmtRange(total.extra) || "0"} additional work`,
        total.left.high < total.rnd.high ? `${fmtRange(total.left) || "0"} still open` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    },
    { label: "Web & backend", value: fmtRange(total.web) || "0", sub: "person-weeks, low–high" },
    { label: "Mobile", value: fmtRange(total.mobile) || "0", sub: "person-weeks, low–high" },
    {
      label: "Other roles",
      value: fmtRange(total.other) || "0",
      sub: others.length ? `person-weeks: ${others.join(", ")}` : "person-weeks",
    },
    {
      label: "Calendar time · expected",
      value: total.core.high > 0 ? `${months("mid")} months` : "—",
      sub: total.core.high > 0 ? `${months("low")} optimistic · ${months("high")} conservative` : "",
    },
    {
      label: "Tasks",
      value: String(total.tasks),
      sub: [
        `${total.done} done`,
        total.inProgress ? `${total.inProgress} in progress` : "",
        total.blocked ? `${total.blocked} blocked` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    },
  ];

  const rowProps = { onOpen: (id: string) => setPanel({ id }), onQuick: quick };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-line bg-card/60 px-4 py-3">
            <div className="text-[11px] text-muted">{t.label}</div>
            <div className="mt-0.5 whitespace-nowrap text-2xl font-semibold tabular-nums text-fg">{t.value}</div>
            {t.sub && <div className="mt-0.5 text-[11px] leading-snug text-muted">{t.sub}</div>}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Show" value={view} options={VIEW_LABEL} onChange={setView} />
        <p className="text-[11.5px] text-muted">Every number on this page is added up from the tasks.</p>
      </div>

      {view === "summary" && <WavesAndEffort tasks={all} />}
      {view === "timeline" && <TimelineView tasks={all} />}
      {view === "assumptions" && <Assumptions />}

      {view === "tasks" && (
        <section className="rounded-3xl border border-line bg-card/40 p-4 sm:p-5">
          <div className="mb-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-fg">The tasks</h2>
                <p className="max-w-3xl text-[12px] text-muted">
                  {`${shownCount} of ${all.length} tasks. `}
                  Set priority and status right on the list. Click a task to edit everything else: wording,
                  layer, wave, plan item, the low–high estimate per role, what it needs and depends on, and
                  notes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={exportCsv}
                  className="rounded-full border border-line bg-bg px-3 py-1.5 text-[11px] font-semibold text-fg transition hover:border-accent/50"
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => setPanel({ start: { layer: 1, wave: "none" } })}
                  className="rounded-full bg-accent px-3.5 py-1.5 text-[11px] font-bold text-ink transition hover:brightness-110"
                >
                  + Add item
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented label="Group by" value={groupBy} options={GROUP_LABEL} onChange={setGroupBy} />
              <Filter
                label="From"
                value={source}
                onChange={setSource}
                options={[
                  ["all", "All"],
                  ["architecture", "The architecture"],
                  ["backlog", "The backlog"],
                  ["plan", "New in the plan"],
                  ["added", "Added here"],
                ]}
              />
              <Filter
                label="Wave"
                value={wave}
                onChange={setWave}
                options={[["all", "All"], ...WAVES.map((w): [WaveFilter, string] => [w.key, w.label])]}
              />
              <Filter
                label="Status"
                value={status}
                onChange={setStatus}
                options={[["all", "All"], ...STATUSES.map((s): [StatusFilter, string] => [s.key, s.label])]}
              />
              <Filter
                label="Priority"
                value={priority}
                onChange={setPriority}
                options={[
                  ["all", "All"],
                  ...PRIORITIES.map((p): [PriorityFilter, string] => [`${p.key}`, `${p.label} · ${p.name}`]),
                  ["none", "No priority"],
                ]}
              />
              <Filter
                label="R&D effort"
                value={effort}
                onChange={setEffort}
                options={[
                  ["all", "All"],
                  ["core", "In the infrastructure plan"],
                  ["extra", "Additional work"],
                  ["none", "No estimate"],
                ]}
              />
              {filtered && (
                <button
                  type="button"
                  onClick={() => {
                    setSource("all");
                    setWave("all");
                    setStatus("all");
                    setPriority("all");
                    setEffort("all");
                  }}
                  className="px-1 text-[11px] font-semibold text-muted underline-offset-4 hover:text-fg hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
            {notice && (
              <p role="alert" className="text-[12px] font-semibold text-drop">
                {notice}
              </p>
            )}
          </div>

          {shownCount === 0 ? (
            <p className="py-8 text-center text-[12px] text-muted">No tasks match these filters.</p>
          ) : (
            <div className="space-y-6">
              {groups.map((g) => {
                const list = g.tasks.filter(shown);
                // An empty layer still shows when nothing is filtered, so it can be added to.
                if (!list.length && !(g.keep && !filtered && !g.tasks.length)) return null;
                return (
                  <TaskGroup
                    key={g.key}
                    title={g.title}
                    note={g.note}
                    summary={summarize(g.tasks)}
                    onAdd={g.start ? () => setPanel({ start: g.start! }) : undefined}
                    addLabel={typeof g.title === "string" ? `Add an item to ${g.title}` : `Add an item to layer ${g.key}`}
                  >
                    <TaskTable view={groupBy} list={list} {...rowProps} />
                  </TaskGroup>
                );
              })}
            </div>
          )}
        </section>
      )}

      {view === "tasks" && plan.loose.length > 0 && (
        <LooseItems items={plan.loose} onOpen={(id) => setPanel({ id })} onQuick={quick} />
      )}

      {panel && ("start" in panel || open) && (
        <TaskPanel
          key={"id" in panel ? panel.id : "new"}
          task={open}
          start={"start" in panel ? panel.start : { layer: 1, wave: "none" }}
          onPatch={patch}
          onCreate={create}
          onDelete={remove}
          onClose={() => setPanel(null)}
        />
      )}
    </div>
  );
}

/** A filter as a labelled dropdown. Its border lights up while it narrows the list. */
function Filter<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <label
      className={
        "flex items-center gap-1 rounded-full border bg-bg py-1 pl-3 pr-1.5 text-[11px] font-semibold text-muted transition " +
        (value === "all" ? "border-line" : "border-accent/70")
      }
    >
      {label}
      <select
        value={value}
        onChange={(ev) => onChange(ev.target.value as T)}
        className="cursor-pointer rounded-full bg-bg py-0.5 text-[11px] font-semibold text-fg focus:outline-none"
      >
        {options.map(([k, text]) => (
          <option key={k} value={k}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap rounded-2xl border border-line bg-bg p-0.5 sm:rounded-full">
      {(Object.keys(options) as T[]).map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={
            "rounded-full px-3 py-1 text-[11px] font-semibold transition " +
            (value === k ? "bg-accent text-ink" : "text-muted hover:text-fg")
          }
        >
          {options[k]}
        </button>
      ))}
    </div>
  );
}

/** Stage identity: a colored dot beside ink text. */
function StageDot({ block }: { block: string }) {
  const b = blockDef(block);
  if (!b) return <>{block}</>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: b.hex }} aria-hidden />
      {b.label}
    </span>
  );
}

/** Where a task stands, as a dot: a ring until it starts, then filled. Always beside its label. */
function StatusDot({ status }: { status: StatusKey }) {
  const look: Record<StatusKey, string> = {
    todo: "border border-muted",
    in_progress: "bg-accent",
    blocked: "bg-drop",
    done: "bg-green-600 dark:bg-green-500",
  };
  return <span aria-hidden className={"h-2 w-2 shrink-0 rounded-full " + look[status]} />;
}

/** A dropdown that reads as a chip — the selects on the list. */
const PICK =
  "max-w-full cursor-pointer rounded-full border py-0.5 pl-2 pr-0.5 text-[11.5px] font-medium transition hover:border-accent/60 focus:border-accent focus:outline-none";

/** Priority is one hue, stronger as it gets more urgent. */
const PRIORITY_LOOK: Record<Priority, string> = {
  0: "border-accent bg-accent/25 text-fg",
  1: "border-accent/60 bg-accent/10 text-fg",
  2: "border-line bg-bg text-fg",
  3: "border-line bg-bg text-fg",
};

function PrioritySelect({ value, label, onChange }: { value: Priority | null; label: string; onChange: (p: Priority | null) => void }) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(ev) => onChange(ev.target.value === "" ? null : (Number(ev.target.value) as Priority))}
      className={`${PICK} ${value === null ? "border-dashed border-line bg-bg text-muted" : PRIORITY_LOOK[value]}`}
    >
      {/* Reads as an invitation while empty, and as the way to clear once set. */}
      <option value="">{value === null ? "Set…" : "No priority"}</option>
      {PRIORITIES.map((p) => (
        <option key={p.key} value={p.key}>
          {p.label} · {p.name}
        </option>
      ))}
    </select>
  );
}

function StatusSelect({ value, label, onChange }: { value: StatusKey; label: string; onChange: (s: StatusKey) => void }) {
  return (
    <span className="flex items-center gap-1.5">
      <StatusDot status={value} />
      <select
        aria-label={label}
        value={value}
        onChange={(ev) => onChange(ev.target.value as StatusKey)}
        className={`${PICK} border-line bg-bg ${value === "todo" ? "text-muted" : "text-fg"}`}
      >
        {STATUSES.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </select>
    </span>
  );
}

/* ============================== Task list ============================== */

/** A group on the list — a wave, a layer, a plan item or a priority — with its numbers. */
function TaskGroup({
  title,
  note,
  summary,
  onAdd,
  addLabel,
  children,
}: {
  title: React.ReactNode;
  note: string;
  /** Every task in the group, whatever the filters show. */
  summary: Summary;
  onAdd?: () => void;
  addLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-line pb-1.5">
        <span className="flex items-center gap-2 text-sm font-semibold text-fg">{title}</span>
        {note && <span className="text-[11px] text-muted">{note}</span>}
        <span className="ml-auto flex items-baseline gap-3 text-[11px] tabular-nums text-muted">
          {summaryLine(summary)}
          {onAdd && (
            <button
              type="button"
              onClick={onAdd}
              aria-label={addLabel}
              className="font-semibold text-fg underline-offset-4 hover:underline"
            >
              + Add item
            </button>
          )}
        </span>
      </div>
      {children}
    </div>
  );
}

type RowProps = {
  onOpen: (id: string) => void;
  onQuick: (id: string, value: TaskPatch) => void;
};

function TaskTable({ view, list, ...row }: { view: GroupBy; list: PlanTask[] } & RowProps) {
  if (!list.length) return <p className="px-2 py-3 text-[12px] text-muted">No tasks here yet.</p>;
  const th = "px-2 py-1 font-semibold";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1180px] table-fixed text-left text-[12.5px]">
        <thead>
          <tr className="text-[10px] uppercase tracking-[0.12em] text-muted">
            <th className={`${th} w-11`}>#</th>
            <th className={th}>Task</th>
            {view !== "wave" && <th className={`${th} w-[6.5rem]`}>Wave</th>}
            <th className={`${th} w-[7.5rem]`}>Priority</th>
            <th className={`${th} w-32`}>Status</th>
            <th className={`${th} w-16 text-right`}>Mobile</th>
            <th className={`${th} w-16 text-right`}>Web</th>
            <th className={`${th} w-[6.5rem]`}>Other roles</th>
            {view !== "item" && <th className={`${th} w-12`}>Item</th>}
            <th className={`${th} w-[24%]`}>Additional work, needs, depends on</th>
          </tr>
        </thead>
        <tbody>
          {list.map((t) => (
            <TaskRow key={t.id} view={view} task={t} {...row} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TaskRow({ view, task: t, onOpen, onQuick }: { view: GroupBy; task: PlanTask } & RowProps) {
  // Done and not-needed tasks step back, so the open work reads first.
  const quiet = t.status === "done" || t.wave === "dropped";
  const ink = quiet ? "text-muted" : "text-fg";
  const stop = (ev: React.MouseEvent) => ev.stopPropagation();
  const moved = t.num !== "" && Number(t.num.split(".")[0]) !== t.layer;
  const weeks = (role: RoleKey) =>
    t.high[role] ? (
      <span className={`font-semibold ${ink}`}>{fmtRange(rangeOf(t, [role]))}</span>
    ) : (
      <span className="text-muted/60">—</span>
    );
  return (
    <tr onClick={() => onOpen(t.id)} className="cursor-pointer border-t border-line/50 align-top transition hover:bg-line/20">
      <td className="px-2 py-2 tabular-nums text-muted">{t.num}</td>
      <td className="px-2 py-2">
        <button type="button" className={`text-left font-medium ${ink}`}>
          {t.title}
        </button>
        {t.detail && <div className="mt-0.5 text-[11.5px] leading-snug text-muted">{t.detail}</div>}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted">
          <SourceTag source={t.source} />
          {t.input && <StageDot block={t.input.block} />}
          {t.source === "added" && t.createdBy && <span>by {t.createdBy}</span>}
          {rnd(t).high > 0 && !t.core && <span className={`${TAG} border-line bg-transparent text-fg`}>Additional work</span>}
          {moved && <span>now in layer {t.layer}</span>}
          {edited(t) && <span className="italic">edited</span>}
        </div>
      </td>
      {view !== "wave" && <td className={`px-2 py-2 ${ink}`}>{waveDef(t.wave).label}</td>}
      <td className="px-2 py-1.5" onClick={stop}>
        <PrioritySelect value={t.priority} label={`Priority of “${t.title}”`} onChange={(priority) => onQuick(t.id, { priority })} />
      </td>
      <td className="px-2 py-1.5" onClick={stop}>
        <StatusSelect value={t.status} label={`Status of “${t.title}”`} onChange={(status) => onQuick(t.id, { status })} />
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{weeks("mobile")}</td>
      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{weeks("web")}</td>
      <td className="px-2 py-2">
        <span className="flex flex-col items-start gap-1">
          {OTHER_ROLES.filter((role) => t.high[role]).map((role) => (
            <span key={role} className={`${TAG} border-line bg-line/40 normal-case tracking-normal text-fg`}>
              {ROLES.find((r) => r.key === role)!.label}
              <span className="ml-1 font-normal tabular-nums text-muted">{fmtRange(rangeOf(t, [role]))}</span>
            </span>
          ))}
        </span>
      </td>
      {view !== "item" && (
        <td className="px-2 py-2 tabular-nums text-muted" title={t.item === "none" ? undefined : itemText(t.item)}>
          {t.item === "none" ? "" : t.item}
        </td>
      )}
      <td className="space-y-0.5 px-2 py-2 text-[12px] leading-snug">
        {t.extra && <div className={`line-clamp-3 ${ink}`}>{t.extra}</div>}
        {t.needs && <div className="line-clamp-2 text-muted">Needs: {t.needs}</div>}
        {t.dependsOn && <div className="line-clamp-2 text-muted">Depends on: {t.dependsOn}</div>}
      </td>
    </tr>
  );
}

/** Where a task came from. */
function SourceTag({ source }: { source: TaskSource }) {
  const look: Record<TaskSource, string> = {
    architecture: "border-accent/50 bg-accent/10",
    backlog: "border-line bg-line/40",
    plan: "border-accent bg-transparent",
    added: "border-dashed border-muted/70 bg-transparent",
  };
  return <span className={`${TAG} ${look[source]} text-fg`}>{SOURCE_LABEL[source]}</span>;
}

/* ============================== Out of the plan ============================== */

/** Items that aren't in a layer — kept in sight, out of the plan and its totals. */
function LooseItems({
  items,
  onOpen,
  onQuick,
}: {
  items: PlanTask[];
  onOpen: (id: string) => void;
  onQuick: (id: string, value: TaskPatch) => void;
}) {
  return (
    <details className="rounded-3xl border border-line bg-card/40 p-4 sm:p-5">
      <summary className="cursor-pointer text-base font-semibold text-fg">
        Out of the plan
        <span className="ml-2 text-[12px] font-normal tabular-nums text-muted">{items.length}</span>
      </summary>
      <p className="mt-1 text-[12px] text-muted">
        Items from 2 · Backlog that the plan doesn&apos;t place, and anything moved out of a layer. They
        aren&apos;t counted in the plan or its totals. Move one to a layer to bring it in.
      </p>
      <ul className="mt-3 divide-y divide-line/50">
        {items.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2 text-[12.5px]">
            <button type="button" onClick={() => onOpen(t.id)} className="min-w-[240px] flex-1 text-left text-fg hover:underline">
              {t.num && <span className="mr-2 tabular-nums text-muted">{t.num}</span>}
              {t.title}
            </button>
            <span className="flex items-center gap-2 text-[11.5px] text-muted">
              <SourceTag source={t.source} />
              {t.input && (
                <>
                  <StageDot block={t.input.block} /> · {t.input.member}
                </>
              )}
            </span>
            <select
              aria-label={`Move “${t.title}” to a layer`}
              value={0}
              onChange={(ev) => onQuick(t.id, { layer: Number(ev.target.value) })}
              className="rounded-full border border-line bg-bg px-3 py-1 text-[11.5px] text-fg focus:border-accent focus:outline-none"
            >
              <option value={0}>Move to a layer…</option>
              {IGNIS_LAYERS.map((f, i) => (
                <option key={f.name} value={i + 1}>
                  {i + 1} · {f.name}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </details>
  );
}

/* ============================== Task panel ============================== */

type Typed = Record<RoleKey, string>;

/** An estimate as it is typed: one box per role, empty where the role has no work. */
function typedFrom(low: Effort, high: Effort): { low: Typed; high: Typed } {
  const side = (pick: Effort) =>
    Object.fromEntries(ROLES.map((r) => [r.key, high[r.key] ? fmtWeeks(pick[r.key] ?? 0) : ""])) as Typed;
  return { low: side(low), high: side(high) };
}

/** What's typed in the estimate, as numbers: only the roles that have one. */
function numbers(w: Typed): Effort {
  const out: Effort = {};
  for (const r of ROLES) if (w[r.key].trim() !== "") out[r.key] = Number(w[r.key]);
  return out;
}

/** Everything about one task, as a side panel: to edit it, or to add a new one (task = null). */
function TaskPanel({
  task: t,
  start,
  onPatch,
  onCreate,
  onDelete,
  onClose,
}: {
  task: PlanTask | null;
  start: Start;
  onPatch: (id: string, value: TaskPatch) => Promise<string | null>;
  onCreate: (value: TaskPatch) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(t?.title ?? "");
  const [detail, setDetail] = useState(t?.detail ?? "");
  const [layer, setLayer] = useState(t?.layer ?? start.layer);
  const [wave, setWave] = useState<WaveKey>(t?.wave ?? start.wave);
  const [item, setItem] = useState<ItemRef>(t?.item ?? "none");
  const [core, setCore] = useState(t?.core ?? false);
  const [est, setEst] = useState(() => typedFrom(t?.low ?? {}, t?.high ?? {}));
  const [extra, setExtra] = useState(t?.extra ?? "");
  const [dependsOn, setDependsOn] = useState(t?.dependsOn ?? "");
  const [drives, setDrives] = useState(t?.drives ?? "");
  const [needs, setNeeds] = useState(t?.needs ?? "");
  const [status, setStatus] = useState<StatusKey>(t?.status ?? "todo");
  const [priority, setPriority] = useState<Priority | null>(t?.priority ?? null);
  const [notes, setNotes] = useState(t?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  // On opening only: a new item starts in its title, an existing one at the top of the panel.
  // (Not on every render — the list refreshes behind the panel, and focus must stay put.)
  const isNew = !t;
  useEffect(() => {
    if (isNew) titleRef.current?.focus();
    else ref.current?.focus();
  }, [isNew]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The total as it will be saved: a role with one number counts it on both ends.
  const sum = ROLES.reduce(
    (n, role) => {
      const l = est.low[role.key].trim() === "" ? null : Number(est.low[role.key]) || 0;
      const h = est.high[role.key].trim() === "" ? null : Number(est.high[role.key]) || 0;
      return { low: n.low + (l ?? h ?? 0), high: n.high + (h ?? l ?? 0) };
    },
    { low: 0, high: 0 }
  );
  const hasRnd = RND_ROLES.some((k) => est.low[k].trim() !== "" || est.high[k].trim() !== "");

  // Does the form say something else than the plan does?
  const p: TaskDefaults | null = t?.plan ?? null;
  const planEst = p ? typedFrom(p.low, p.high) : null;
  const differs =
    !!p &&
    (title.trim() !== p.title ||
      detail.trim() !== p.detail ||
      layer !== p.layer ||
      wave !== p.wave ||
      item !== p.item ||
      core !== p.core ||
      extra.trim() !== p.extra ||
      dependsOn.trim() !== p.dependsOn ||
      drives.trim() !== p.drives ||
      needs.trim() !== p.needs ||
      ROLES.some((r) => est.low[r.key] !== planEst!.low[r.key] || est.high[r.key] !== planEst!.high[r.key]));

  function backToPlan() {
    if (!p) return;
    setTitle(p.title);
    setDetail(p.detail);
    setLayer(p.layer);
    setWave(p.wave);
    setItem(p.item);
    setCore(p.core);
    setEst(typedFrom(p.low, p.high));
    setExtra(p.extra);
    setDependsOn(p.dependsOn);
    setDrives(p.drives);
    setNeeds(p.needs);
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const clean = title.replace(/\s+/g, " ").trim();
    if (!clean) {
      setError("Give the item a title.");
      titleRef.current?.focus();
      return;
    }
    setSaving(true);
    // Everything is sent; the server keeps only what differs from the plan.
    const value: TaskPatch = {
      title: clean,
      detail,
      layer,
      wave,
      item,
      core,
      low: numbers(est.low),
      high: numbers(est.high),
      extra,
      dependsOn,
      drives,
      needs,
      status,
      priority,
      notes,
    };
    const err = t ? await onPatch(t.id, value) : await onCreate(value);
    setSaving(false);
    if (err) setError(err.charAt(0).toUpperCase() + err.slice(1));
    else onClose();
  }

  async function destroy() {
    if (!t) return;
    setSaving(true);
    const err = await onDelete(t.id);
    setSaving(false);
    if (err) {
      setError(err);
      setConfirming(false);
    } else onClose();
  }

  const field = "w-full rounded-xl border border-line bg-bg px-3 py-2 text-[13px] text-fg placeholder:text-muted/60 focus:border-accent focus:outline-none";
  const label = "mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.15em] text-muted";
  const weeksInput = "w-full rounded-lg border border-line bg-bg px-2 py-1 text-right text-[13px] tabular-nums text-fg placeholder:text-muted/50 focus:border-accent focus:outline-none";
  const estimateRow = "grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] items-center gap-x-2 px-3";

  const heading = !t ? "New item" : t.num ? `Task ${t.num} · ${layerName(t.layer)}` : "Out of the plan";

  const texts = [
    {
      id: "task-extra",
      name: "Additional work to be ready",
      value: extra,
      set: setExtra,
      hint: "What else it takes to be ready — or why it isn't needed, or what is unclear",
    },
    { id: "task-depends", name: "Depends on", value: dependsOn, set: setDependsOn, hint: "The tasks that have to come first" },
    {
      id: "task-drives",
      name: "What drives the range",
      value: drives,
      set: setDrives,
      hint: "What makes the estimate land low or high",
    },
    { id: "task-needs", name: "What it needs", value: needs, set: setNeeds, hint: "Tools, licences, access, vendors, data…" },
  ];

  // Portal: keeps the panel above the page whatever its containers do. Below the
  // present-mode controls (z-40), so those stay usable while presenting.
  return createPortal(
    <div className="fixed inset-0 z-30 flex justify-end">
      <div className="absolute inset-0 bg-black/25" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t ? `Edit — ${t.title}` : "Add an item"}
        className="relative h-full w-full max-w-[560px] overflow-y-auto border-l border-line bg-bg shadow-2xl outline-none"
      >
        <form onSubmit={submit} className="flex min-h-full flex-col">
          <div className="sticky top-0 z-10 border-b border-line bg-bg px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-automate">{heading}</div>
                <h2 className="mt-1 text-lg font-semibold leading-snug text-fg">{t ? "Edit the task" : "Add an item to the plan"}</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line text-sm text-muted transition hover:text-fg"
              >
                ✕
              </button>
            </div>
            {t && (
              <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-muted">
                <SourceTag source={t.source} />
                {t.source === "architecture" && "From 3 · Architecture"}
                {t.source === "plan" && "Added by the infrastructure plan"}
                {t.source === "added" && `Added here${t.createdBy ? ` by ${t.createdBy}` : ""}`}
                {t.input && (
                  <>
                    From 2 · Backlog — <StageDot block={t.input.block} /> ·{" "}
                    {t.input.kind === "missing" ? "missing" : "built, needs a connection"} · added by {t.input.member}
                    {t.input.targets.length > 0 &&
                      ` · connects to ${t.input.targets.map((x) => (isBlockKey(x) ? blockDef(x)!.label : x)).join(", ")}`}
                  </>
                )}
              </p>
            )}
            {differs && (
              <p className="mt-2 text-[11.5px] text-muted">
                Differs from the plan.{" "}
                <button type="button" onClick={backToPlan} className="font-semibold text-fg underline-offset-4 hover:underline">
                  Back to the plan&apos;s values
                </button>
              </p>
            )}
          </div>

          <div className="flex-1 space-y-5 px-5 py-5">
            <div>
              <label htmlFor="task-title" className={label}>
                Title
              </label>
              <textarea
                id="task-title"
                ref={titleRef}
                rows={2}
                maxLength={MAX_TITLE}
                value={title}
                onChange={(ev) => setTitle(ev.target.value)}
                placeholder="What needs to be built or done"
                className={`${field} font-medium`}
              />
            </div>

            <div>
              <label htmlFor="task-detail" className={label}>
                Detail
              </label>
              <textarea
                id="task-detail"
                rows={2}
                maxLength={MAX_DETAIL}
                value={detail}
                onChange={(ev) => setDetail(ev.target.value)}
                placeholder="One or two lines on what it covers"
                className={field}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-status" className={label}>
                  Status
                </label>
                <select id="task-status" value={status} onChange={(ev) => setStatus(ev.target.value as StatusKey)} className={field}>
                  {STATUSES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="task-priority" className={label}>
                  Priority
                </label>
                <select
                  id="task-priority"
                  value={priority ?? ""}
                  onChange={(ev) => setPriority(ev.target.value === "" ? null : (Number(ev.target.value) as Priority))}
                  className={field}
                >
                  <option value="">No priority</option>
                  {PRIORITIES.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-layer" className={label}>
                  Layer
                </label>
                <select id="task-layer" value={layer} onChange={(ev) => setLayer(Number(ev.target.value))} className={field}>
                  {IGNIS_LAYERS.map((f, i) => (
                    <option key={f.name} value={i + 1}>
                      {i + 1} · {f.name}
                    </option>
                  ))}
                  <option value={0}>Out of the plan</option>
                </select>
              </div>
              <div>
                <label htmlFor="task-wave" className={label}>
                  Wave
                </label>
                <select id="task-wave" value={wave} onChange={(ev) => setWave(ev.target.value as WaveKey)} className={field}>
                  {WAVES.map((w) => (
                    <option key={w.key} value={w.key}>
                      {w.label} · {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="task-item" className={label}>
                Plan item that delivers it
              </label>
              <select id="task-item" value={item} onChange={(ev) => setItem(ev.target.value as ItemRef)} className={field}>
                <option value="none">No plan item</option>
                {PLAN_ITEMS.map((i) => (
                  <option key={i.key} value={i.key}>
                    {i.key} · {i.name}
                  </option>
                ))}
              </select>
            </div>

            <fieldset>
              <legend className={label}>Estimate · person-weeks per role</legend>
              <div className="overflow-hidden rounded-xl border border-line">
                <div className={`${estimateRow} bg-card/60 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted`}>
                  <span>Role</span>
                  <span className="text-right">Low</span>
                  <span className="text-right">High</span>
                </div>
                {ROLES.map((role) => (
                  <div key={role.key} className={`${estimateRow} border-t border-line/60 py-1.5`}>
                    <span className="text-[12.5px] text-fg">{role.label}</span>
                    {(["low", "high"] as const).map((end) => (
                      <input
                        key={end}
                        type="number"
                        aria-label={`${role.label}, ${end} estimate in person-weeks`}
                        inputMode="decimal"
                        min={0}
                        max={MAX_WEEKS}
                        step={0.5}
                        value={est[end][role.key]}
                        onChange={(ev) => setEst((w) => ({ ...w, [end]: { ...w[end], [role.key]: ev.target.value } }))}
                        placeholder="0"
                        className={weeksInput}
                      />
                    ))}
                  </div>
                ))}
                <div className={`${estimateRow} border-t border-line bg-card/60 py-2 text-[12.5px] font-semibold tabular-nums text-fg`}>
                  <span>Total</span>
                  <span className="pr-2 text-right">{fmtWeeks(sum.low)}</span>
                  <span className="pr-2 text-right">{fmtWeeks(sum.high)}</span>
                </div>
              </div>
              <p className="mt-2 text-[11.5px] text-muted">
                Low is the case where it goes smoothly, high the cautious one. A single number counts for
                both. Leave a role empty if it has no work on this task.
              </p>
              <label className="mt-3 flex items-start gap-2 text-[12.5px] text-fg">
                <input
                  type="checkbox"
                  checked={core}
                  onChange={(ev) => setCore(ev.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                />
                <span>
                  The mobile and web effort is part of the infrastructure plan&apos;s own estimate
                  <span className="block text-[11.5px] text-muted">
                    {core
                      ? "It counts in the calendar view and on the timeline."
                      : hasRnd
                        ? "Unticked, it counts as additional work: in the totals, not on the timeline."
                        : "Unticked, any mobile or web effort counts as additional work."}
                  </span>
                </span>
              </label>
            </fieldset>

            {texts.map((x) => (
              <div key={x.id}>
                <label htmlFor={x.id} className={label}>
                  {x.name}
                </label>
                <textarea
                  id={x.id}
                  rows={2}
                  maxLength={MAX_TEXT}
                  value={x.value}
                  onChange={(ev) => x.set(ev.target.value)}
                  placeholder={x.hint}
                  className={field}
                />
              </div>
            ))}

            <div>
              <label htmlFor="task-notes" className={label}>
                Notes
              </label>
              <textarea
                id="task-notes"
                rows={3}
                maxLength={MAX_NOTES}
                value={notes}
                onChange={(ev) => setNotes(ev.target.value)}
                placeholder="Assumptions, open questions, decisions…"
                className={field}
              />
            </div>
          </div>

          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-bg px-5 py-3">
            {confirming ? (
              <>
                <span className="text-[12.5px] font-semibold text-fg">Delete this item for everyone?</span>
                <span className="flex items-center gap-2">
                  <button type="button" onClick={() => setConfirming(false)} className="rounded-full px-3 py-1.5 text-xs font-semibold text-muted hover:text-fg">
                    Keep it
                  </button>
                  <button
                    type="button"
                    onClick={destroy}
                    disabled={saving}
                    className="rounded-full bg-drop px-4 py-1.5 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-50"
                  >
                    {saving ? "Deleting…" : "Delete"}
                  </button>
                </span>
              </>
            ) : (
              <>
                <span className="text-[11.5px] text-muted">
                  {error ? (
                    <span role="alert" className="font-semibold text-drop">
                      {error}
                    </span>
                  ) : t?.updatedAt ? (
                    `Last edited${t.updatedBy ? ` by ${t.updatedBy}` : ""} · ${new Date(t.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
                  ) : t ? (
                    "Not edited yet"
                  ) : (
                    "Everyone on the team will see it."
                  )}
                </span>
                <span className="flex items-center gap-2">
                  {t?.source === "added" && (
                    <button
                      type="button"
                      onClick={() => setConfirming(true)}
                      className="rounded-full px-3 py-1.5 text-xs font-semibold text-muted hover:text-drop"
                    >
                      Delete
                    </button>
                  )}
                  <button type="button" onClick={onClose} className="rounded-full px-3 py-1.5 text-xs font-semibold text-muted hover:text-fg">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-full bg-accent px-4 py-1.5 text-xs font-bold text-ink transition hover:brightness-110 disabled:opacity-50"
                  >
                    {saving ? "Saving…" : t ? "Save" : "Add item"}
                  </button>
                </span>
              </>
            )}
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
