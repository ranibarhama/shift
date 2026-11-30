/**
 * The task plan — server-only DB queries (see src/lib/taskPlan.ts).
 *
 * One row per task that someone has touched, in `task_estimates` (the table's
 * name is from when it only held estimates). An item added on the page lives
 * here entirely; an architecture or backlog task has a row only once it's edited.
 */

import { row, rows, run } from "./db";
import { MAX_MEMBER } from "./buildingBlocks";
import { genId } from "./buildingBlocksDb";
import {
  ADDED_PREFIX,
  ARCH_TASKS,
  BLANK_FIELDS,
  MAX_ADDED,
  applyPatch,
  isAddedTaskId,
  readStored,
  type TaskFields,
  type TaskRecord,
  type TaskRecords,
} from "./taskPlan";

type TaskRow = {
  task_id: string;
  data: string;
  updated_by: string | null;
  updated_at: number;
};

function parseRow(r: TaskRow): TaskRecord | null {
  let data: unknown;
  try {
    data = JSON.parse(r.data);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  return {
    ...readStored(d),
    createdAt: typeof d.createdAt === "number" ? d.createdAt : null,
    createdBy: typeof d.createdBy === "string" ? d.createdBy : "",
    updatedBy: r.updated_by ?? "",
    updatedAt: Number(r.updated_at),
  };
}

export async function listTaskRecords(): Promise<TaskRecords> {
  const rs = await rows<TaskRow>("SELECT * FROM task_estimates");
  const out: TaskRecords = {};
  for (const r of rs) {
    const t = parseRow(r);
    if (t) out[r.task_id] = t;
  }
  return out;
}

const memberOf = (body: Record<string, unknown>) =>
  typeof body.member === "string" ? body.member.trim().slice(0, MAX_MEMBER) : "";

async function write(
  id: string,
  fields: TaskFields,
  created: Pick<TaskRecord, "createdAt" | "createdBy">,
  member: string
): Promise<TaskRecord> {
  const now = Date.now();
  await run(
    `INSERT INTO task_estimates (task_id, data, updated_by, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(task_id) DO UPDATE SET
       data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    [id, JSON.stringify({ ...fields, ...created }), member || null, now]
  );
  return { ...fields, ...created, updatedBy: member, updatedAt: now };
}

export type SaveResult = { ok: true; task: TaskRecord } | { ok: false; error: string; status: number };

/** Changes one task: only the fields that were sent. */
export async function updateTask(id: string, body: Record<string, unknown>): Promise<SaveResult> {
  const saved = await row<TaskRow>("SELECT * FROM task_estimates WHERE task_id = ?", [id]);
  const existing = saved ? parseRow(saved) : null;

  // The wording the task has when nobody edited it. An added item has none: its title is its own.
  let original: { title: string; detail: string } | null = null;
  if (isAddedTaskId(id)) {
    if (!existing) return { ok: false, error: "unknown task", status: 404 };
  } else {
    const arch = ARCH_TASKS.find((t) => t.id === id);
    if (arch) original = { title: arch.title, detail: arch.detail };
    else {
      const input = await row<{ text: string }>(
        "SELECT text FROM block_inputs WHERE id = ? AND kind IN ('missing', 'connect')",
        [id]
      );
      if (!input) return { ok: false, error: "unknown task", status: 404 };
      original = { title: input.text, detail: "" };
    }
  }

  const applied = applyPatch(existing ?? BLANK_FIELDS, body, { titleRequired: !original });
  if (!applied.ok) return { ok: false, error: applied.error, status: 400 };
  const fields = applied.value;
  if (original) {
    // Saved only when it differs, so a task that was never reworded follows its source.
    if (fields.title === original.title) fields.title = null;
    if (fields.detail === original.detail) fields.detail = null;
  }

  const task = await write(
    id,
    fields,
    { createdAt: existing?.createdAt ?? null, createdBy: existing?.createdBy ?? "" },
    memberOf(body)
  );
  return { ok: true, task };
}

export type CreateResult = { ok: true; id: string; task: TaskRecord } | { ok: false; error: string; status: number };

/** Adds an item to the plan. */
export async function createTask(body: Record<string, unknown>): Promise<CreateResult> {
  const applied = applyPatch(BLANK_FIELDS, body, { titleRequired: true });
  if (!applied.ok) return { ok: false, error: applied.error, status: 400 };
  if (applied.value.layer === null) return { ok: false, error: "pick a layer", status: 400 };

  const count = await row<{ n: number }>(
    "SELECT COUNT(*) AS n FROM task_estimates WHERE substr(task_id, 1, ?) = ?",
    [ADDED_PREFIX.length, ADDED_PREFIX]
  );
  if (Number(count?.n ?? 0) >= MAX_ADDED) {
    return { ok: false, error: `the plan already has ${MAX_ADDED} added items — remove one first`, status: 409 };
  }

  const member = memberOf(body);
  const id = genId(ADDED_PREFIX.slice(0, -1));
  const task = await write(id, { ...applied.value, detail: applied.value.detail ?? "" }, { createdAt: Date.now(), createdBy: member }, member);
  return { ok: true, id, task };
}

/** Deletes an item that was added on the page. Architecture and backlog tasks can't be deleted. */
export async function deleteTask(id: string): Promise<boolean> {
  if (!isAddedTaskId(id)) return false;
  const saved = await row<{ task_id: string }>("SELECT task_id FROM task_estimates WHERE task_id = ?", [id]);
  if (!saved) return false;
  await run("DELETE FROM task_estimates WHERE task_id = ?", [id]);
  return true;
}
