"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { blockDef, isBlockKey, type BlockInput } from "@/lib/buildingBlocks";
import { IGNIS_LAYERS } from "@/lib/ignisFrames";
import {
  BLANK_FIELDS,
  MAX_DETAIL,
  MAX_NEEDS,
  MAX_NOTES,
  MAX_TITLE,
  MAX_WEEKS,
  PRIORITIES,
  ROLES,
  STATUSES,
  buildPlan,
  fmtRange,
  fmtWeeks,
  taskRange,
  type Effort,
  type PlanTask,
  type Priority,
  type RoleKey,
  type StatusKey,
  type TaskPatch,
  type TaskRecord,
  type TaskRecords,
  type TaskSource,
} from "@/lib/taskPlan";

/* -----------------------------------------------------------------------------
 * Phase 2 · 4 · Updated Backlog Tasks & Resources — every task it takes to build
 * the architecture: the tasks the architecture itself calls for, the step 2
 * backlog items each layer answers, and items added here. Every task can be
 * edited (wording, layer, status, priority) and costed as a range: low and high
 * person-weeks per role. The list groups by layer or by priority; the summary on
 * top adds the estimates up by layer and by role.
 * -------------------------------------------------------------------------- */

const POLL_MS = 15_000;
/** The name picked on Gaps and Connections — recorded as who last edited a task. */
const MEMBER_KEY = "shift_member";

type GroupBy = "layer" | "priority";
type SourceFilter = "all" | TaskSource;
type StatusFilter = "all" | StatusKey;
/** "none" = tasks with no priority yet; otherwise the priority's number as text. */
type PriorityFilter = "all" | "none" | `${Priority}`;
type CostFilter = "all" | "estimated" | "todo";

const GROUP_LABEL: Record<GroupBy, string> = { layer: "Layer", priority: "Priority" };
const SOURCE_LABEL: Record<TaskSource, string> = {
  architecture: "Architecture",
  backlog: "Backlog",
  added: "Added",
};

const BLANK_RECORD: TaskRecord = { ...BLANK_FIELDS, createdAt: null, createdBy: "", updatedBy: "", updatedAt: 0 };

const layerName = (n: number) => IGNIS_LAYERS[n - 1].name;
const statusLabel = (s: StatusKey) => STATUSES.find((x) => x.key === s)!.label;
const priorityText = (p: Priority | null) => {
  const d = PRIORITIES.find((x) => x.key === p);
  return d ? `${d.label} · ${d.name}` : "No priority";
};
const statusOf = (r?: TaskRecord): StatusKey => r?.status ?? "todo";
const priorityOf = (r?: TaskRecord): Priority | null => r?.priority ?? null;

function memberName(): string {
  try {
    return localStorage.getItem(MEMBER_KEY) ?? "";
  } catch {
    return ""; // no name on record
  }
}

type Range = { low: number; high: number };

/** A group's (or the whole plan's) numbers. Done tasks aren't counted as effort still to spend. */
function summarize(tasks: PlanTask[], records: TaskRecords) {
  const open = tasks.filter((t) => statusOf(records[t.id]) !== "done");
  const byRole = {} as Record<RoleKey, Range>;
  for (const r of ROLES) {
    byRole[r.key] = {
      low: open.reduce((n, t) => n + (records[t.id]?.low[r.key] ?? 0), 0),
      high: open.reduce((n, t) => n + (records[t.id]?.high[r.key] ?? 0), 0),
    };
  }
  const count = (s: StatusKey) => tasks.filter((t) => statusOf(records[t.id]) === s).length;
  return {
    tasks: tasks.length,
    done: tasks.length - open.length,
    inProgress: count("in_progress"),
    blocked: count("blocked"),
    open: open.length,
    estimated: open.filter((t) => taskRange(records[t.id]).high > 0).length,
    byRole,
    low: open.reduce((n, t) => n + taskRange(records[t.id]).low, 0),
    high: open.reduce((n, t) => n + taskRange(records[t.id]).high, 0),
  };
}

type Summary = ReturnType<typeof summarize>;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "12 tasks · 3 done · 2 of 9 estimated · 4–6.5 person-weeks" */
function summaryLine(s: Summary) {
  if (s.tasks > 0 && s.open === 0) return `${plural(s.tasks, "task")} · all done`;
  return [
    plural(s.tasks, "task"),
    s.done ? `${s.done} done` : "",
    `${s.estimated} of ${s.open} estimated`,
    `${fmtRange(s.low, s.high) || "0"} person-weeks`,
  ]
    .filter(Boolean)
    .join(" · ");
}

type Panel = { id: string } | { newIn: number };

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
  const [groupBy, setGroupBy] = useState<GroupBy>("layer");
  const [source, setSource] = useState<SourceFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [priority, setPriority] = useState<PriorityFilter>("all");
  const [cost, setCost] = useState<CostFilter>("all");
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
      if (now) setRecords((m) => ({ ...m, [id]: { ...BLANK_RECORD, ...m[id], ...value } }));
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
  const all = useMemo(() => plan.layers.flat(), [plan]);
  const total = useMemo(() => summarize(all, records), [all, records]);
  const open = panel && "id" in panel ? ([...all, ...plan.loose].find((t) => t.id === panel.id) ?? null) : null;

  const shown = (t: PlanTask) => {
    const r = records[t.id];
    if (source !== "all" && t.source !== source) return false;
    if (status !== "all" && statusOf(r) !== status) return false;
    if (priority !== "all" && String(priorityOf(r) ?? "none") !== priority) return false;
    if (cost === "all") return true;
    const estimated = taskRange(r).high > 0;
    // "To estimate" is the work still to cost: not done, no estimate yet.
    return cost === "estimated" ? estimated : !estimated && statusOf(r) !== "done";
  };
  const filtered = source !== "all" || status !== "all" || priority !== "all" || cost !== "all";
  const shownCount = all.filter(shown).length;

  const priorityGroups = [...PRIORITIES.map((p) => p.key), null].map((p) => {
    const tasks = all.filter((t) => priorityOf(records[t.id]) === p);
    return { p, tasks, list: tasks.filter(shown) };
  });

  function exportCsv() {
    const cell = (v: string) => {
      const safe = /^[=+\-@]/.test(v) ? `'${v}` : v; // no spreadsheet formulas
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const weeks = (n: number | undefined) => (n ? fmtWeeks(n) : "");
    const rows = [
      [
        "#",
        "Layer",
        "Task",
        "Detail",
        "From",
        "Stage",
        "Added by",
        "Priority",
        "Status",
        ...ROLES.flatMap((r) => [`${r.label} · low (person-weeks)`, `${r.label} · high (person-weeks)`]),
        "Total · low (person-weeks)",
        "Total · high (person-weeks)",
        "What it needs",
        "Notes",
      ],
      ...all.map((t) => {
        const r = records[t.id];
        const range = taskRange(r);
        const p = PRIORITIES.find((x) => x.key === priorityOf(r));
        return [
          t.num,
          `${t.layer} · ${layerName(t.layer)}`,
          t.title,
          t.detail,
          SOURCE_LABEL[t.source],
          t.input ? (blockDef(t.input.block)?.label ?? "") : "",
          t.input?.member ?? r?.createdBy ?? "",
          p ? `${p.label} · ${p.name}` : "",
          statusLabel(statusOf(r)),
          ...ROLES.flatMap((role) => (r?.high[role.key] ? [fmtWeeks(r.low[role.key] ?? 0), fmtWeeks(r.high[role.key]!)] : ["", ""])),
          range.high ? fmtWeeks(range.low) : "",
          weeks(range.high),
          r?.needs ?? "",
          r?.notes ?? "",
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

  const from = (s: TaskSource) => all.filter((t) => t.source === s).length;
  const tiles = [
    {
      label: "Tasks in the plan",
      value: String(total.tasks),
      sub: [`${from("architecture")} architecture`, `${from("backlog")} backlog`, from("added") ? `${from("added")} added` : ""]
        .filter(Boolean)
        .join(" · "),
    },
    { label: "Done", value: `${total.done} of ${total.tasks}`, sub: "" },
    { label: "In progress", value: String(total.inProgress), sub: total.blocked ? `${total.blocked} blocked` : "" },
    { label: "Estimated so far", value: `${total.estimated} of ${total.open}`, sub: "of the tasks not done" },
    { label: "Effort still to spend · person-weeks", value: fmtRange(total.low, total.high) || "0", sub: "low–high" },
  ];

  const rowProps = { records, onOpen: (id: string) => setPanel({ id }), onQuick: quick };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-line bg-card/60 px-4 py-3">
            <div className="text-[11px] text-muted">{t.label}</div>
            <div className="mt-0.5 text-2xl font-semibold tabular-nums text-fg">{t.value}</div>
            {t.sub && <div className="mt-0.5 text-[11px] text-muted">{t.sub}</div>}
          </div>
        ))}
      </div>

      <EffortByLayer plan={plan.layers} records={records} total={total} />

      <section className="rounded-3xl border border-line bg-card/40 p-4 sm:p-5">
        <div className="mb-4 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-fg">The tasks</h2>
              <p className="max-w-3xl text-[12px] text-muted">
                {`${shownCount} of ${all.length} tasks. `}
                Set priority and status right on the list. Click a task to edit everything: wording,
                layer, a low–high estimate in person-weeks per role, what it needs, and notes.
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
                onClick={() => setPanel({ newIn: 1 })}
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
              options={[["all", "All"], ["architecture", "The architecture"], ["backlog", "The backlog"], ["added", "Added here"]]}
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
              label="Estimate"
              value={cost}
              onChange={setCost}
              options={[["all", "All"], ["estimated", "Estimated"], ["todo", "To estimate"]]}
            />
            {filtered && (
              <button
                type="button"
                onClick={() => {
                  setSource("all");
                  setStatus("all");
                  setPriority("all");
                  setCost("all");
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
        ) : groupBy === "layer" ? (
          <div className="space-y-6">
            {plan.layers.map((tasks, i) => {
              const list = tasks.filter(shown);
              // A layer with no tasks at all still shows when nothing is filtered, so it can be added to.
              if (!list.length && (filtered || tasks.length)) return null;
              return (
                <TaskGroup
                  key={i}
                  title={
                    <>
                      <LayerBadge n={i + 1} />
                      {layerName(i + 1)}
                    </>
                  }
                  note={`Unlocks: ${IGNIS_LAYERS[i].unlock}`}
                  summary={summarize(tasks, records)}
                  onAdd={() => setPanel({ newIn: i + 1 })}
                  addLabel={`Add an item to ${layerName(i + 1)}`}
                >
                  <TaskTable view="layer" list={list} {...rowProps} />
                </TaskGroup>
              );
            })}
          </div>
        ) : (
          <div className="space-y-6">
            {priorityGroups
              .filter((g) => g.list.length)
              .map((g) => (
                <TaskGroup
                  key={String(g.p)}
                  title={priorityText(g.p)}
                  note={g.p === null ? "Give these a priority to rank them." : ""}
                  summary={summarize(g.tasks, records)}
                >
                  <TaskTable view="priority" list={g.list} {...rowProps} />
                </TaskGroup>
              ))}
          </div>
        )}
      </section>

      {plan.loose.length > 0 && <LooseItems items={plan.loose} onOpen={(id) => setPanel({ id })} onQuick={quick} />}

      {panel && ("newIn" in panel || open) && (
        <TaskPanel
          key={"id" in panel ? panel.id : "new"}
          task={open}
          record={open ? records[open.id] : undefined}
          startLayer={"newIn" in panel ? panel.newIn : 1}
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
    <div role="radiogroup" aria-label={label} className="flex rounded-full border border-line bg-bg p-0.5">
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

/** A layer's number, the same on the summary and on the task groups. */
function LayerBadge({ n }: { n: number }) {
  return (
    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-line bg-bg text-[11px] font-semibold tabular-nums text-fg">
      {n}
    </span>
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

const TAG = "inline-flex items-center rounded border px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide";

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

/* ============================== Effort by layer ============================== */

/** The cost summary: person-weeks per layer and per role, low–high, as far as it's been estimated. */
function EffortByLayer({ plan, records, total }: { plan: PlanTask[][]; records: TaskRecords; total: Summary }) {
  const rows = plan.map((tasks, i) => ({ n: i + 1, ...summarize(tasks, records) }));
  const max = Math.max(...rows.map((r) => r.high));
  const num = (v: Range) => fmtRange(v.low, v.high) || <span className="text-muted/60">—</span>;
  const width = (v: number) => (max ? `${(v / max) * 100}%` : 0);

  return (
    <section className="rounded-3xl border border-line bg-card/40 p-4 sm:p-5">
      <div className="mb-3">
        <h2 className="text-base font-semibold text-fg">Effort by layer</h2>
        <p className="text-[12px] text-muted">
          Person-weeks per role, as a low–high range, added up from the estimates below. Done tasks
          aren&apos;t counted. On the bar, the solid part is the low estimate and the light part runs up to
          the high one.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[940px] text-left text-[12.5px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-[0.12em] text-muted">
              <th className="px-2 py-1 font-semibold">Layer</th>
              <th className="px-2 py-1 text-right font-semibold">Tasks</th>
              <th className="px-2 py-1 text-right font-semibold">Estimated</th>
              {ROLES.map((r) => (
                <th key={r.key} className="px-2 py-1 text-right font-semibold">
                  {r.label}
                </th>
              ))}
              <th className="w-36 px-2 py-1 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.n} className="border-t border-line/50">
                <td className="px-2 py-2">
                  <span className="flex items-center gap-2 font-medium text-fg">
                    <LayerBadge n={r.n} />
                    {layerName(r.n)}
                  </span>
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-fg">
                  {r.tasks}
                  {r.done > 0 && <span className="text-muted"> · {r.done} done</span>}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-muted">
                  {r.estimated} of {r.open}
                </td>
                {ROLES.map((role) => (
                  <td key={role.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-fg">
                    {num(r.byRole[role.key])}
                  </td>
                ))}
                <td className="px-2 py-2 text-right">
                  <div className="whitespace-nowrap font-semibold tabular-nums text-fg">{num(r)}</div>
                  <div className="relative mt-1 h-1 overflow-hidden rounded-full bg-line/60" aria-hidden>
                    <div className="absolute inset-y-0 right-0 rounded-full bg-accent/40" style={{ width: width(r.high) }} />
                    <div className="absolute inset-y-0 right-0 rounded-full bg-accent" style={{ width: width(r.low) }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line font-semibold text-fg">
              <td className="px-2 py-2">All layers</td>
              <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                {total.tasks}
                {total.done > 0 && <span className="font-normal text-muted"> · {total.done} done</span>}
              </td>
              <td className="whitespace-nowrap px-2 py-2 text-right font-normal tabular-nums text-muted">
                {total.estimated} of {total.open}
              </td>
              {ROLES.map((role) => (
                <td key={role.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                  {num(total.byRole[role.key])}
                </td>
              ))}
              <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{num(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

/* ============================== Task list ============================== */

/** A group on the list — a layer, or a priority — with its numbers. */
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
  records: TaskRecords;
  onOpen: (id: string) => void;
  onQuick: (id: string, value: TaskPatch) => void;
};

function TaskTable({ view, list, ...row }: { view: GroupBy; list: PlanTask[] } & RowProps) {
  if (!list.length) return <p className="px-2 py-3 text-[12px] text-muted">No tasks here yet.</p>;
  const th = "px-2 py-1 font-semibold";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1060px] table-fixed text-left text-[12.5px]">
        <thead>
          <tr className="text-[10px] uppercase tracking-[0.12em] text-muted">
            <th className={`${th} w-11`}>#</th>
            <th className={`${th} ${view === "layer" ? "w-[30%]" : ""}`}>Task</th>
            {view === "priority" && <th className={`${th} w-48`}>Layer</th>}
            <th className={`${th} w-28`}>From</th>
            <th className={`${th} w-[7.5rem]`}>Priority</th>
            <th className={`${th} w-32`}>Status</th>
            <th className={`${th} w-28 whitespace-nowrap text-right`}>Person-weeks</th>
            <th className={`${th} w-40`}>Who</th>
            {view === "layer" && <th className={th}>What it needs</th>}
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

function TaskRow({ view, task: t, records, onOpen, onQuick }: { view: GroupBy; task: PlanTask } & RowProps) {
  const r = records[t.id];
  const range = taskRange(r);
  const done = statusOf(r) === "done";
  const stop = (ev: React.MouseEvent) => ev.stopPropagation();
  return (
    <tr onClick={() => onOpen(t.id)} className="cursor-pointer border-t border-line/50 align-top transition hover:bg-line/20">
      <td className="px-2 py-2 tabular-nums text-muted">{t.num}</td>
      <td className="px-2 py-2">
        <button type="button" className={"text-left font-medium " + (done ? "text-muted" : "text-fg")}>
          {t.title}
        </button>
        {t.detail && <div className="mt-0.5 text-[11.5px] leading-snug text-muted">{t.detail}</div>}
      </td>
      {view === "priority" && (
        <td className="px-2 py-2 text-fg">
          <span className="flex items-start gap-2">
            <LayerBadge n={t.layer} />
            {layerName(t.layer)}
          </span>
        </td>
      )}
      <td className="px-2 py-2 text-fg">
        <span className="flex flex-col items-start gap-1">
          <SourceTag source={t.source} />
          {t.input && (
            <span className="text-[11.5px] text-muted">
              <StageDot block={t.input.block} />
            </span>
          )}
          {t.source === "added" && r?.createdBy && <span className="text-[11.5px] text-muted">by {r.createdBy}</span>}
        </span>
      </td>
      <td className="px-2 py-1.5" onClick={stop}>
        <PrioritySelect
          value={priorityOf(r)}
          label={`Priority of “${t.title}”`}
          onChange={(priority) => onQuick(t.id, { priority })}
        />
      </td>
      <td className="px-2 py-1.5" onClick={stop}>
        <StatusSelect value={statusOf(r)} label={`Status of “${t.title}”`} onChange={(status) => onQuick(t.id, { status })} />
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
        {range.high ? (
          <span className={"font-semibold " + (done ? "text-muted" : "text-fg")}>{fmtRange(range.low, range.high)}</span>
        ) : done ? (
          <span className="text-muted/60">—</span>
        ) : (
          <span className="text-[11px] font-semibold text-fg underline decoration-accent decoration-2 underline-offset-4">Estimate</span>
        )}
      </td>
      <td className="px-2 py-2">
        <span className="flex flex-wrap gap-1">
          {ROLES.filter((role) => r?.high[role.key]).map((role) => (
            <span key={role.key} className={`${TAG} border-line bg-line/40 normal-case tracking-normal text-fg`}>
              {role.label}
              <span className="ml-1 tabular-nums font-normal text-muted">
                {fmtRange(r!.low[role.key] ?? 0, r!.high[role.key]!)}
              </span>
            </span>
          ))}
        </span>
      </td>
      {view === "layer" && (
        <td className="px-2 py-2 text-fg">
          <span className="line-clamp-2">{r?.needs}</span>
        </td>
      )}
    </tr>
  );
}

/** Where a task came from. */
function SourceTag({ source }: { source: TaskSource }) {
  const look: Record<TaskSource, string> = {
    architecture: "border-accent/50 bg-accent/10",
    backlog: "border-line bg-line/40",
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
        Items from 2 · Backlog that this architecture doesn&apos;t answer, and anything moved out of a
        layer. They aren&apos;t counted in the plan or its totals. Move one to a layer to bring it in.
      </p>
      <ul className="mt-3 divide-y divide-line/50">
        {items.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2 text-[12.5px]">
            <button type="button" onClick={() => onOpen(t.id)} className="min-w-[240px] flex-1 text-left text-fg hover:underline">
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

type Weeks = Record<RoleKey, string>;

/** What's typed in the estimate, as numbers: only the roles that have one. */
function typed(w: Weeks): Effort {
  const out: Effort = {};
  for (const r of ROLES) if (w[r.key].trim() !== "") out[r.key] = Number(w[r.key]);
  return out;
}

/** Everything about one task, as a side panel: to edit it, or to add a new one (task = null). */
function TaskPanel({
  task: t,
  record: r,
  startLayer,
  onPatch,
  onCreate,
  onDelete,
  onClose,
}: {
  task: PlanTask | null;
  record?: TaskRecord;
  /** A new item starts in this layer. */
  startLayer: number;
  onPatch: (id: string, value: TaskPatch) => Promise<string | null>;
  onCreate: (value: TaskPatch) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const weeks = (pick: (role: RoleKey) => number | undefined) =>
    Object.fromEntries(
      ROLES.map((role) => [role.key, r?.high[role.key] ? fmtWeeks(pick(role.key) ?? 0) : ""])
    ) as Weeks;

  const [title, setTitle] = useState(t?.title ?? "");
  const [detail, setDetail] = useState(t?.detail ?? "");
  const [layer, setLayer] = useState(t?.layer ?? startLayer);
  const [status, setStatus] = useState<StatusKey>(statusOf(r));
  const [priority, setPriority] = useState<Priority | null>(priorityOf(r));
  const [low, setLow] = useState<Weeks>(() => weeks((k) => r?.low[k]));
  const [high, setHigh] = useState<Weeks>(() => weeks((k) => r?.high[k]));
  const [needs, setNeeds] = useState(r?.needs ?? "");
  const [notes, setNotes] = useState(r?.notes ?? "");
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
      const l = low[role.key].trim() === "" ? null : Number(low[role.key]) || 0;
      const h = high[role.key].trim() === "" ? null : Number(high[role.key]) || 0;
      return { low: n.low + (l ?? h ?? 0), high: n.high + (h ?? l ?? 0) };
    },
    { low: 0, high: 0 }
  );

  const reworded = !!t?.original && (title.trim() !== t.original.title || detail.trim() !== t.original.detail);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const clean = title.replace(/\s+/g, " ").trim();
    if (!clean) {
      setError("Give the item a title.");
      titleRef.current?.focus();
      return;
    }
    setSaving(true);
    const value: TaskPatch = { title: clean, detail, status, priority, low: typed(low), high: typed(high), needs, notes };
    // An untouched layer isn't sent, so a task that was never moved keeps following its default.
    if (!t || layer !== t.layer) value.layer = layer;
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
        className="relative h-full w-full max-w-[540px] overflow-y-auto border-l border-line bg-bg shadow-2xl outline-none"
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
                {t.source === "added" && `Added here${r?.createdBy ? ` by ${r.createdBy}` : ""}`}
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
              {reworded && (
                <p className="mt-1.5 text-[11.5px] text-muted">
                  Original: “{t!.original!.title}”{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setTitle(t!.original!.title);
                      setDetail(t!.original!.detail);
                    }}
                    className="font-semibold text-fg underline-offset-4 hover:underline"
                  >
                    Use the original wording
                  </button>
                </p>
              )}
            </div>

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
                    {(
                      [
                        ["low", low, setLow],
                        ["high", high, setHigh],
                      ] as const
                    ).map(([end, value, set]) => (
                      <input
                        key={end}
                        type="number"
                        aria-label={`${role.label}, ${end} estimate in person-weeks`}
                        inputMode="decimal"
                        min={0}
                        max={MAX_WEEKS}
                        step={0.5}
                        value={value[role.key]}
                        onChange={(ev) => set((w) => ({ ...w, [role.key]: ev.target.value }))}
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
            </fieldset>

            <div>
              <label htmlFor="task-needs" className={label}>
                What it needs
              </label>
              <textarea
                id="task-needs"
                rows={3}
                maxLength={MAX_NEEDS}
                value={needs}
                onChange={(ev) => setNeeds(ev.target.value)}
                placeholder="Tools, licences, access, vendors, budget…"
                className={field}
              />
            </div>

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
                placeholder="Assumptions, dependencies, open questions…"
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
                  ) : r?.updatedAt ? (
                    `Last edited${r.updatedBy ? ` by ${r.updatedBy}` : ""} · ${new Date(r.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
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
