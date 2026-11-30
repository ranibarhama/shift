import { NextResponse } from "next/server";
import { createTask, listTaskRecords } from "@/lib/taskPlanDb";

export const dynamic = "force-dynamic";

// Public routes: Phase 2 has no roles (same as /api/building-blocks).
export async function GET() {
  const tasks = await listTaskRecords();
  return NextResponse.json({ tasks });
}

/** Adds an item to the plan. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const res = await createTask(body);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ id: res.id, task: res.task });
}
