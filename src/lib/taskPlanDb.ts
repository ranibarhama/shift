/**
 * The task plan — server-only DB queries (see src/lib/taskPlan.ts).
 *
 * One row per task that someone has touched, in `task_estimates` (the table's
 * name is from when it only held estimates). An item added on the page lives
 * here entirely; a plan or backlog task has a row only once it's edited, and the
 * row holds only what differs from the plan.
 */

import { row, rows, run } from "./db";
import { MAX_MEMBER } from "./buildingBlocks";
import { genId } from "./buildingBlocksDb";
import {
  ADDED_PREFIX,
  BLANK_DEFAULTS,
  BLANK_FIELDS,
  MAX_ADDED,
  STORED_VERSION,
  applyPatch,
  isAddedTaskId,
  planSeed,
  readStored,
  seedDefaults,
  type TaskDefaults,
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
    [id, JSON.stringify({ v: STORED_VERSION, ...fields, ...created }), member || null, now]
  );
  return { ...fields, ...created, updatedBy: member, updatedAt: now };
}

/**
 * What the plan says about a task — the values its fields fall back to. null when
 * there's no such task. An added item has no plan values: its title is its own.
 */
async function defaultsFor(id: string, exists: boolean): Promise<TaskDefaults | null> {
  if (isAddedTaskId(id)) return exists ? BLANK_DEFAULTS : null;
  const seed = planSeed(id);
  if (seed && seed.source !== "backlog") return seedDefaults(seed);
  const input = await row<{ text: string }>(
    "SELECT text FROM block_inputs WHERE id = ? AND kind IN ('missing', 'connect')",
    [id]
  );
  if (seed) return seedDefaults(seed, input?.text);
  return input ? { ...BLANK_DEFAULTS, title: input.text } : null;
}

export type SaveResult = { ok: true; task: TaskRecord } | { ok: false; error: string; status: number };

/** Changes one task: only the fields that were sent. */
export async function updateTask(id: string, body: Record<string, unknown>): Promise<SaveResult> {
  const saved = await row<TaskRow>("SELECT * FROM task_estimates WHERE task_id = ?", [id]);
  const existing = saved ? parseRow(saved) : null;
  const defaults = await defaultsFor(id, !!existing);
  if (!defaults) return { ok: false, error: "unknown task", status: 404 };

  const applied = applyPatch(existing ?? BLANK_FIELDS, body, defaults, { titleRequired: isAddedTaskId(id) });
  if (!applied.ok) return { ok: false, error: applied.error, status: 400 };

  const task = await write(
    id,
    applied.value,
    { createdAt: existing?.createdAt ?? null, createdBy: existing?.createdBy ?? "" },
    memberOf(body)
  );
  return { ok: true, task };
}

export type CreateResult = { ok: true; id: string; task: TaskRecord } | { ok: false; error: string; status: number };

/** Adds an item to the plan. */
export async function createTask(body: Record<string, unknown>): Promise<CreateResult> {
  if (body.layer === undefined || body.layer === null) return { ok: false, error: "pick a layer", status: 400 };
  const applied = applyPatch(BLANK_FIELDS, body, BLANK_DEFAULTS, { titleRequired: true });
  if (!applied.ok) return { ok: false, error: applied.error, status: 400 };

  const count = await row<{ n: number }>(
    "SELECT COUNT(*) AS n FROM task_estimates WHERE substr(task_id, 1, ?) = ?",
    [ADDED_PREFIX.length, ADDED_PREFIX]
  );
  if (Number(count?.n ?? 0) >= MAX_ADDED) {
    return { ok: false, error: `the plan already has ${MAX_ADDED} added items — remove one first`, status: 409 };
  }

  const member = memberOf(body);
  const id = genId(ADDED_PREFIX.slice(0, -1));
  const task = await write(id, applied.value, { createdAt: Date.now(), createdBy: member }, member);
  return { ok: true, id, task };
}

/** Deletes an item that was added on the page. Plan and backlog tasks can't be deleted. */
export async function deleteTask(id: string): Promise<boolean> {
  if (!isAddedTaskId(id)) return false;
  const saved = await row<{ task_id: string }>("SELECT task_id FROM task_estimates WHERE task_id = ?", [id]);
  if (!saved) return false;
  await run("DELETE FROM task_estimates WHERE task_id = ?", [id]);
  return true;
}
