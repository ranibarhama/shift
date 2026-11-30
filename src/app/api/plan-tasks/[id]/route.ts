import { NextResponse } from "next/server";
import { deleteTask, updateTask } from "@/lib/taskPlanDb";

type Ctx = { params: Promise<{ id: string }> };

// Public routes: anyone on the team can edit a task, or remove an item that was added on the page.
export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const res = await updateTask(id, body);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ task: res.task });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!(await deleteTask(id))) return NextResponse.json({ error: "unknown task" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
