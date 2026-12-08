import { createClient, type Client, type InValue } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

/**
 * Database client.
 *
 * In production (Vercel) we use a remote Turso database via:
 *   - TURSO_DATABASE_URL (libsql://…)
 *   - TURSO_AUTH_TOKEN
 *
 * In local dev (no env vars) we fall back to a local libsql file at data/shift.db
 * so devs can hack without touching production data.
 */

const DATA_DIR = path.join(process.cwd(), "data");
const LOCAL_DB_PATH = path.join(DATA_DIR, "shift.db");

let _client: Client | null = null;
let _initPromise: Promise<void> | null = null;

function buildClient(): Client {
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;

  if (url && url.trim()) {
    return createClient({ url, authToken });
  }

  // Local fallback — file-backed libsql
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  return createClient({ url: `file:${LOCAL_DB_PATH}` });
}

/** Returns the libsql client and ensures schema + seed have run (once per process). */
export async function getDb(): Promise<Client> {
  if (!_client) _client = buildClient();
  if (!_initPromise) {
    _initPromise = ensureSchema(_client).then(() => seedIfEmpty(_client!));
  }
  await _initPromise;
  return _client;
}

/* -------------------- query helpers -------------------- */

/**
 * Convert a libsql Row (which has a custom prototype) into a plain JS object
 * so it can safely cross Server → Client component boundaries in Next 15.
 */
function plain<T>(r: unknown): T {
  return Object.fromEntries(Object.entries(r as Record<string, unknown>)) as T;
}

export async function row<T = Record<string, unknown>>(
  sql: string,
  args: InValue[] = []
): Promise<T | null> {
  const db = await getDb();
  const r = await db.execute({ sql, args });
  return r.rows[0] ? plain<T>(r.rows[0]) : null;
}

export async function rows<T = Record<string, unknown>>(
  sql: string,
  args: InValue[] = []
): Promise<T[]> {
  const db = await getDb();
  const r = await db.execute({ sql, args });
  return r.rows.map((row) => plain<T>(row));
}

export async function run(sql: string, args: InValue[] = []): Promise<void> {
  const db = await getDb();
  await db.execute({ sql, args });
}

/* -------------------- schema + seed -------------------- */

async function ensureSchema(db: Client) {
  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS processes (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('main','department')),
      department_role TEXT,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stages (
      id TEXT PRIMARY KEY,
      process_id TEXT NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      goal TEXT NOT NULL DEFAULT '',
      x REAL NOT NULL DEFAULT 0,
      y REAL NOT NULL DEFAULT 0,
      tag TEXT,
      owner_role TEXT,
      connected_main_stage_id TEXT REFERENCES stages(id) ON DELETE SET NULL,
      order_index INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      stage_id TEXT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
      author_role TEXT,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_comments_stage ON comments(stage_id);

    /* Global participant dictionary — shared across every workflow */
    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL
    );

    /* Link between stages and participants (m2m) */
    CREATE TABLE IF NOT EXISTS stage_participants (
      stage_id TEXT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
      participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (stage_id, participant_id)
    );
    CREATE INDEX IF NOT EXISTS idx_stage_participants_stage ON stage_participants(stage_id);
    CREATE INDEX IF NOT EXISTS idx_stage_participants_participant ON stage_participants(participant_id);

    CREATE TABLE IF NOT EXISTS edges (
      id TEXT PRIMARY KEY,
      process_id TEXT NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
      source_stage_id TEXT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
      target_stage_id TEXT NOT NULL REFERENCES stages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      stage_id TEXT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('participant','task','pain_point','missing')),
      content TEXT NOT NULL,
      tag TEXT,
      author_role TEXT,
      order_index INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_stages_process ON stages(process_id);
    CREATE INDEX IF NOT EXISTS idx_edges_process ON edges(process_id);
    CREATE INDEX IF NOT EXISTS idx_items_stage ON items(stage_id);

    /* One brief per Big Stone, filled by the nominated leader(s)
     * after the workshop. JSON-encoded multi-value fields kept as
     * TEXT so the data stays portable across the libsql/Turso pair. */
    CREATE TABLE IF NOT EXISTS stone_briefs (
      stone_key TEXT PRIMARY KEY,
      leaders TEXT,
      kpis TEXT,
      outcome TEXT,
      pilot TEXT,
      people TEXT,
      review_date TEXT,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    /* Pilot board — initiatives the team proposes for the pilot. */
    CREATE TABLE IF NOT EXISTS pilot_initiatives (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      author_role TEXT,
      selected INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    /* Per (initiative × stage) gaps — what's missing to run the
     * initiative through that stage. Cascading delete from initiative. */
    CREATE TABLE IF NOT EXISTS pilot_gaps (
      id TEXT PRIMARY KEY,
      initiative_id TEXT NOT NULL REFERENCES pilot_initiatives(id) ON DELETE CASCADE,
      stage_key TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'tool',
      type_other TEXT,
      owner TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      notes TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pilot_gaps_initiative ON pilot_gaps(initiative_id);
    CREATE INDEX IF NOT EXISTS idx_pilot_gaps_stage ON pilot_gaps(stage_key);

    /* Standalone pilot tasks — execution work that isn't a stage gap
     * (e.g. "book kickoff", "share pilot brief"). Optionally tied to an
     * initiative; NULL initiative_id = general pilot task. */
    CREATE TABLE IF NOT EXISTS pilot_tasks (
      id TEXT PRIMARY KEY,
      initiative_id TEXT,
      title TEXT NOT NULL,
      owner TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      due_date TEXT,
      notes TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pilot_tasks_initiative ON pilot_tasks(initiative_id);

    /* Iteration 2 canvas — a single free-form node/edge graph stored as
     * one JSON document. Row id is always 'canvas'. */
    CREATE TABLE IF NOT EXISTS iteration2 (
      id TEXT PRIMARY KEY,
      graph TEXT,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    /* Small key/value store for one-off app flags. */
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    /* Phase 2 · Step 1 building blocks — one row per team-member entry.
     * kind: have | missing | connect.
     * targets: JSON array of where it needs to connect (block keys or free
     *   text) — connect and missing items. target is the legacy single value.
     * unsure: 1 when a missing item's connection is "I'm not sure".
     * category: system | tool | process | infrastructure. */
    CREATE TABLE IF NOT EXISTS block_inputs (
      id TEXT PRIMARY KEY,
      block TEXT NOT NULL,
      member TEXT NOT NULL,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      target TEXT,
      targets TEXT,
      unsure INTEGER NOT NULL DEFAULT 0,
      category TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_block_inputs_block ON block_inputs(block);

    /* Phase 2 · Step 4 task plan — one row per task someone has touched.
     * task_id: a plan task id (src/lib/infraPlan.ts), a block_inputs id, or
     *   tsk_… for an item added on the page (which lives here entirely).
     * data: JSON with v: 2 — status, priority, notes, and whatever differs
     *   from the plan: wording, layer, wave, plan item, low and high
     *   person-weeks per role, needs and dependencies. Rows without v are
     *   from before the plan; readStored() in taskPlan.ts reads both. */
    CREATE TABLE IF NOT EXISTS task_estimates (
      task_id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_by TEXT,
      updated_at INTEGER NOT NULL
    );
  `);

  // One-time reset of the Iteration 2 canvas when the seed changes.
  // Bump ITERATION2_SEED_VERSION to re-seed everyone from SEED_GRAPH.
  const ITERATION2_SEED_VERSION = "loop-v1";
  const seedFlag = await db.execute(
    "SELECT value FROM app_meta WHERE key = 'iteration2_seed'"
  );
  const seedVal = (seedFlag.rows[0] as unknown as { value?: string } | undefined)
    ?.value;
  if (seedVal !== ITERATION2_SEED_VERSION) {
    await db.execute("DELETE FROM iteration2 WHERE id = 'canvas'");
    await db.execute({
      sql: "INSERT INTO app_meta (key, value) VALUES ('iteration2_seed', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      args: [ITERATION2_SEED_VERSION],
    });
  }

  // Migrations: block_inputs columns added after the table first shipped.
  const blockCols = (await db.execute("PRAGMA table_info(block_inputs)")).rows.map(
    (r) => (r as unknown as { name: string }).name
  );
  if (!blockCols.includes("category")) {
    await db.execute("ALTER TABLE block_inputs ADD COLUMN category TEXT");
  }
  if (!blockCols.includes("unsure")) {
    await db.execute("ALTER TABLE block_inputs ADD COLUMN unsure INTEGER NOT NULL DEFAULT 0");
  }
  if (!blockCols.includes("targets")) {
    await db.execute("ALTER TABLE block_inputs ADD COLUMN targets TEXT");
    // Carry each legacy single target over into the new list.
    const legacy = await db.execute(
      "SELECT id, target FROM block_inputs WHERE target IS NOT NULL AND targets IS NULL"
    );
    for (const r of legacy.rows as unknown as { id: string; target: string }[]) {
      await db.execute({
        sql: "UPDATE block_inputs SET targets = ? WHERE id = ?",
        args: [JSON.stringify([r.target]), r.id],
      });
    }
  }

  // Migration: add order_index to processes if it doesn't exist yet
  const procCols = await db.execute("PRAGMA table_info(processes)");
  const procColNames = procCols.rows.map(
    (r) => (r as unknown as { name: string }).name
  );
  if (!procColNames.includes("order_index")) {
    await db.execute(
      "ALTER TABLE processes ADD COLUMN order_index INTEGER NOT NULL DEFAULT 0"
    );
    // Backfill: within each department, order by created_at so existing
    // workflows keep their effective order. Uses window functions (SQLite 3.25+).
    await db.execute(`
      UPDATE processes
      SET order_index = (
        SELECT row_num - 1 FROM (
          SELECT id, ROW_NUMBER() OVER (
            PARTITION BY department_role ORDER BY created_at ASC
          ) AS row_num
          FROM processes
          WHERE type = 'department'
        ) AS t
        WHERE t.id = processes.id
      )
      WHERE type = 'department'
    `);
  }

  // Migration: add owner_role / goal columns to stages if they don't exist yet
  const stageCols = await db.execute("PRAGMA table_info(stages)");
  const colNames = stageCols.rows.map((r) => (r as unknown as { name: string }).name);
  if (!colNames.includes("owner_role")) {
    await db.execute("ALTER TABLE stages ADD COLUMN owner_role TEXT");
  }
  if (!colNames.includes("goal")) {
    await db.execute("ALTER TABLE stages ADD COLUMN goal TEXT NOT NULL DEFAULT ''");
  }

  // Migration: add custom_kpis column on stone_briefs
  const briefCols = await db.execute("PRAGMA table_info(stone_briefs)");
  const briefColNames = briefCols.rows.map(
    (r) => (r as unknown as { name: string }).name
  );
  if (!briefColNames.includes("custom_kpis")) {
    await db.execute("ALTER TABLE stone_briefs ADD COLUMN custom_kpis TEXT");
  }

  // Migration: add due_date column on pilot_gaps
  const pilotGapCols = await db.execute("PRAGMA table_info(pilot_gaps)");
  const pilotGapColNames = pilotGapCols.rows.map(
    (r) => (r as unknown as { name: string }).name
  );
  if (!pilotGapColNames.includes("due_date")) {
    await db.execute("ALTER TABLE pilot_gaps ADD COLUMN due_date TEXT");
  }

  // Migration: add kpis + custom_kpis columns on pilot_initiatives
  const pilotInitCols = await db.execute(
    "PRAGMA table_info(pilot_initiatives)"
  );
  const pilotInitColNames = pilotInitCols.rows.map(
    (r) => (r as unknown as { name: string }).name
  );
  if (!pilotInitColNames.includes("kpis")) {
    await db.execute("ALTER TABLE pilot_initiatives ADD COLUMN kpis TEXT");
  }
  if (!pilotInitColNames.includes("custom_kpis")) {
    await db.execute(
      "ALTER TABLE pilot_initiatives ADD COLUMN custom_kpis TEXT"
    );
  }

  // Migration: add roi / horizon columns on items
  const itemCols = await db.execute("PRAGMA table_info(items)");
  const itemColNames = itemCols.rows.map((r) => (r as unknown as { name: string }).name);
  if (!itemColNames.includes("roi")) {
    await db.execute("ALTER TABLE items ADD COLUMN roi TEXT");
  }
  if (!itemColNames.includes("horizon")) {
    await db.execute("ALTER TABLE items ADD COLUMN horizon TEXT");
  }
  if (!itemColNames.includes("effort")) {
    await db.execute("ALTER TABLE items ADD COLUMN effort TEXT");
  }

  // Migration: move free-text participant items into the new participants
  // dictionary + stage_participants link table. Idempotent — once the source
  // rows are gone, this block does nothing.
  const oldParts = await db.execute(
    "SELECT DISTINCT content FROM items WHERE kind = 'participant' AND content != ''"
  );
  if (oldParts.rows.length > 0) {
    const now = Date.now();
    // Make a participant row for every distinct label (skip duplicates)
    for (const r of oldParts.rows) {
      const label = ((r as unknown as { content: string }).content || "").trim();
      if (!label) continue;
      const existing = await db.execute({
        sql: "SELECT id FROM participants WHERE label = ?",
        args: [label],
      });
      if (existing.rows.length === 0) {
        const id = `prt_${Math.random().toString(36).slice(2, 10)}`;
        await db.execute({
          sql: "INSERT INTO participants (id, label, created_at) VALUES (?, ?, ?)",
          args: [id, label, now],
        });
      }
    }
    // Link every item to its stage via the new join table, then drop the items
    const all = await db.execute(
      "SELECT id, stage_id, content FROM items WHERE kind = 'participant'"
    );
    for (const r of all.rows) {
      const row = r as unknown as { id: string; stage_id: string; content: string };
      const label = (row.content || "").trim();
      if (!label) continue;
      const p = await db.execute({
        sql: "SELECT id FROM participants WHERE label = ?",
        args: [label],
      });
      const participantId = p.rows[0]
        ? ((p.rows[0] as unknown as { id: string }).id)
        : null;
      if (participantId) {
        await db.execute({
          sql: "INSERT OR IGNORE INTO stage_participants (stage_id, participant_id, created_at) VALUES (?, ?, ?)",
          args: [row.stage_id, participantId, now],
        });
      }
    }
    await db.execute("DELETE FROM items WHERE kind = 'participant'");
  }

  // Migration: if items.kind CHECK is the old 3-value version, rebuild the table.
  const tableSql = await db.execute(
    "SELECT sql FROM sqlite_master WHERE type='table' AND name='items'"
  );
  const sql = (tableSql.rows[0]?.sql as string | undefined) ?? "";
  if (sql && !sql.includes("'missing'")) {
    await db.executeMultiple(`
      BEGIN;
      CREATE TABLE items_new (
        id TEXT PRIMARY KEY,
        stage_id TEXT NOT NULL REFERENCES stages(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('participant','task','pain_point','missing')),
        content TEXT NOT NULL,
        tag TEXT,
        author_role TEXT,
        order_index INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
      INSERT INTO items_new (id, stage_id, kind, content, tag, author_role, order_index, created_at)
        SELECT id, stage_id, kind, content, tag, author_role, order_index, created_at FROM items;
      DROP TABLE items;
      ALTER TABLE items_new RENAME TO items;
      CREATE INDEX IF NOT EXISTS idx_items_stage ON items(stage_id);
      COMMIT;
    `);
  }
}

async function seedIfEmpty(db: Client) {
  const countR = await db.execute("SELECT COUNT(*) AS c FROM processes");
  const c = Number(countR.rows[0]?.c ?? 0);
  if (c > 0) return;

  const now = Date.now();
  const mainId = "main";

  await db.execute({
    sql: "INSERT INTO processes (id, type, department_role, name, created_at) VALUES (?, 'main', NULL, ?, ?)",
    args: [mainId, "Main B2C Workflow", now],
  });

  const mainStages = [
    { id: "s_discover", name: "Discover", desc: "Identify the user / market opportunity", x: 80, y: 200 },
    { id: "s_define", name: "Define", desc: "Frame the problem & success metrics", x: 380, y: 200 },
    { id: "s_design", name: "Design", desc: "Concepting, UX, prototypes", x: 680, y: 200 },
    { id: "s_build", name: "Build", desc: "Engineering & content production", x: 980, y: 200 },
    { id: "s_launch", name: "Launch", desc: "Go-to-market & rollout", x: 1280, y: 200 },
    { id: "s_measure", name: "Measure & Iterate", desc: "Analytics, learn, adjust", x: 1580, y: 200 },
  ];

  for (let i = 0; i < mainStages.length; i++) {
    const s = mainStages[i];
    await db.execute({
      sql: "INSERT INTO stages (id, process_id, name, description, x, y, order_index) VALUES (?, ?, ?, ?, ?, ?, ?)",
      args: [s.id, mainId, s.name, s.desc, s.x, s.y, i],
    });
  }

  for (let i = 0; i < mainStages.length - 1; i++) {
    await db.execute({
      sql: "INSERT INTO edges (id, process_id, source_stage_id, target_stage_id) VALUES (?, ?, ?, ?)",
      args: [`e_${i}`, mainId, mainStages[i].id, mainStages[i + 1].id],
    });
  }

  const depts: Array<{ role: string; name: string }> = [
    { role: "ux", name: "UX Workflow" },
    { role: "marketing", name: "Marketing Workflow" },
    { role: "product", name: "Product Workflow" },
    { role: "ops", name: "Ops Workflow" },
    { role: "analyst", name: "Analytics Workflow" },
  ];
  for (const d of depts) {
    await db.execute({
      sql: "INSERT INTO processes (id, type, department_role, name, created_at) VALUES (?, 'department', ?, ?, ?)",
      args: [`dept_${d.role}`, d.role, d.name, now],
    });
  }
}
