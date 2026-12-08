import Link from "next/link";
import Topbar from "@/components/Topbar";
import TaskPlanView from "@/components/TaskPlanView";
import { listBlockInputs } from "@/lib/buildingBlocksDb";
import { listTaskRecords } from "@/lib/taskPlanDb";
import type { BlockInput } from "@/lib/buildingBlocks";
import type { TaskRecords } from "@/lib/taskPlan";

export const metadata = {
  title: "4 · Updated Backlog Tasks & Resources · Shift",
};
export const dynamic = "force-dynamic";

/** Phase 2 · 4 — the updated backlog: the infrastructure plan's tasks, waves and estimates, all editable. */
export default async function Stage2TasksResourcesPage() {
  let inputs: BlockInput[] = [];
  let records: TaskRecords = {};
  try {
    [inputs, records] = await Promise.all([listBlockInputs(), listTaskRecords()]);
  } catch {
    // Keep the page usable even if the DB is unreachable: the plan's tasks still show.
  }

  const link = "font-semibold text-fg underline-offset-4 hover:underline";

  return (
    <div className="flex flex-1 flex-col">
      <Topbar stage={2} />
      <main className="mx-auto w-full max-w-7xl px-6 py-10">
        <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-1.5 text-xs text-muted">
          <Link href="/" className="hover:text-fg">
            All phases
          </Link>
          <span aria-hidden>›</span>
          <Link href="/stage-2" className="hover:text-fg">
            Phase 2
          </Link>
          <span aria-hidden>›</span>
          <span className="text-fg">4 · Updated Backlog Tasks &amp; Resources</span>
        </nav>

        <header className="mb-8">
          <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-automate">
            Shift · Phase 2
          </div>
          <h1 className="mt-1 flex items-center gap-3 text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-card text-lg font-semibold text-fg">
              4
            </span>
            Updated Backlog Tasks &amp; Resources
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            The backlog and the scope of work for bringing the architecture to life, from R&amp;D&apos;s
            Ignis infrastructure plan. Every task from{" "}
            <Link href="/stage-2/architecture" className={link}>
              3 · Architecture
            </Link>{" "}
            and{" "}
            <Link href="/stage-2/backlog" className={link}>
              2 · Backlog
            </Link>
            , and the tasks the plan adds, with its wave, a low and a high estimate in person-weeks, and
            what it needs. Every field can be edited; set status and priority right on the list, and add
            items as they come up.
          </p>
        </header>

        <TaskPlanView initialInputs={inputs} initialRecords={records} />
      </main>
    </div>
  );
}
