"use client";

import { IGNIS_LAYERS } from "@/lib/ignisFrames";
import {
  ASSUMPTIONS,
  BUILD_WAVES,
  CAPACITY,
  PLAN_ITEMS,
  WAVES,
  addRanges,
  counts,
  fmtRange,
  fmtWeeks,
  foldNums,
  rangeOf,
  scenarios,
  summarize,
  timeline,
  type PlanTask,
  type WaveKey,
} from "@/lib/taskPlan";
import { LayerBadge, RangeBar, Section, WAVE_HEX, Weeks, layerName, plural, waveDef } from "./taskPlanUi";

/* -----------------------------------------------------------------------------
 * Phase 2 · 4 — the plan added up: by wave, by plan item, by layer, and on a
 * calendar. Nothing here is typed in: every number comes from the tasks, so it
 * follows whatever is edited on the list.
 * -------------------------------------------------------------------------- */

const th = "px-2 py-1 font-semibold";
const td = "px-2 py-2";
const num = `${td} whitespace-nowrap text-right tabular-nums text-fg`;
const head = "text-[10px] uppercase tracking-[0.12em] text-muted";

/* ============================== Waves and effort ============================== */

export function WavesAndEffort({ tasks }: { tasks: PlanTask[] }) {
  return (
    <div className="space-y-6">
      <ByWave tasks={tasks} />
      <ByItem tasks={tasks} />
      <ByLayer tasks={tasks} />
    </div>
  );
}

function ByWave({ tasks }: { tasks: PlanTask[] }) {
  const inWave = (w: WaveKey) => tasks.filter((t) => t.wave === w);
  const rows = BUILD_WAVES.map((w) => ({ wave: waveDef(w), ...summarize(inWave(w)) }));
  const built = summarize(tasks.filter((t) => BUILD_WAVES.includes(t.wave)));
  const rest = WAVES.filter((w) => !BUILD_WAVES.includes(w.key)).map((w) => ({ wave: w, list: inWave(w.key) }));
  const outside = summarize(tasks.filter((t) => !BUILD_WAVES.includes(t.wave)));
  const max = Math.max(...rows.map((r) => r.rnd.high));

  return (
    <Section
      title="The waves"
      intro="The plan is built in three waves, following the order of the architecture's frames. Person-weeks of R&D, low–high: the infrastructure plan's own estimate, and the additional work that makes the backlog tasks ready."
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-[12.5px]">
          <thead>
            <tr className={head}>
              <th className={`${th} w-44`}>Wave</th>
              <th className={th}>What the infrastructure plan delivers</th>
              <th className={`${th} text-right`}>Tasks</th>
              <th className={`${th} text-right`}>Infrastructure plan</th>
              <th className={`${th} text-right`}>Additional work</th>
              <th className={`${th} w-32 text-right`}>R&amp;D total</th>
              <th className={`${th} text-right`}>Other roles</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.wave.key} className="border-t border-line/50 align-top">
                <td className={td}>
                  <div className="font-semibold text-fg">{r.wave.label}</div>
                  <div className="text-[11.5px] text-muted">{r.wave.name}</div>
                </td>
                <td className={`${td} text-[12px] leading-snug text-fg`}>{r.wave.delivers}</td>
                <td className={num}>
                  {r.tasks}
                  {r.done > 0 && <span className="text-muted"> · {r.done} done</span>}
                </td>
                <td className={num}>
                  <Weeks value={r.core} />
                </td>
                <td className={num}>
                  <Weeks value={r.extra} />
                </td>
                <td className={`${td} text-right`}>
                  <div className="whitespace-nowrap font-semibold tabular-nums text-fg">
                    <Weeks value={r.rnd} />
                  </div>
                  <RangeBar value={r.rnd} max={max} />
                </td>
                <td className={num}>
                  <Weeks value={r.other} />
                </td>
              </tr>
            ))}
            {outside.rnd.high > 0 && (
              <tr className="border-t border-line/50">
                <td className={`${td} text-fg`} colSpan={2}>
                  Estimated, but not in a wave
                </td>
                <td className={num} />
                <td className={num}>
                  <Weeks value={outside.core} />
                </td>
                <td className={num}>
                  <Weeks value={outside.extra} />
                </td>
                <td className={`${num} font-semibold`}>
                  <Weeks value={outside.rnd} />
                </td>
                <td className={num}>
                  <Weeks value={outside.other} />
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t border-line font-semibold text-fg">
              <td className={td} colSpan={2}>
                All three waves
              </td>
              <td className={num}>{built.tasks}</td>
              <td className={num}>
                <Weeks value={built.core} />
              </td>
              <td className={num}>
                <Weeks value={built.extra} />
              </td>
              <td className={num}>
                <Weeks value={built.rnd} />
              </td>
              <td className={num}>
                <Weeks value={built.other} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <dl className="mt-4 grid gap-x-6 gap-y-2 border-t border-line/60 pt-3 text-[12px] sm:grid-cols-2">
        {rest
          .filter((g) => g.list.length)
          .map((g) => (
            <div key={g.wave.key}>
              <dt className="font-semibold text-fg">
                {g.wave.label} <span className="font-normal text-muted">· {plural(g.list.length, "task")}</span>
              </dt>
              <dd className="tabular-nums text-muted">
                {g.wave.name}: {foldNums(g.list.map((t) => t.num))}
              </dd>
            </div>
          ))}
      </dl>
    </Section>
  );
}

function ByItem({ tasks }: { tasks: PlanTask[] }) {
  const counted = tasks.filter(counts);
  const rows = PLAN_ITEMS.map((item) => {
    const mine = counted.filter((t) => t.item === item.key);
    const core = mine.filter((t) => t.core);
    const waves = BUILD_WAVES.filter((w) => core.some((t) => t.wave === w));
    return {
      item,
      waves: waves.length ? waves.join(" · ") : "",
      nums: foldNums(mine.map((t) => t.num)),
      mobile: addRanges(...core.map((t) => rangeOf(t, ["mobile"]))),
      web: addRanges(...core.map((t) => rangeOf(t, ["web"]))),
    };
  });
  const mobile = addRanges(...rows.map((r) => r.mobile));
  const web = addRanges(...rows.map((r) => r.web));
  const max = Math.max(...rows.map((r) => r.mobile.high + r.web.high));

  return (
    <Section
      title="The infrastructure plan, item by item"
      intro="R&D's own items, with their numbering, and the tasks each one delivers. Person-weeks, low–high, split into mobile and web and backend. Additional work isn't counted here."
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-[12.5px]">
          <thead>
            <tr className={head}>
              <th className={`${th} w-12`}>Item</th>
              <th className={th}>What it is</th>
              <th className={`${th} w-20`}>Wave</th>
              <th className={th}>Tasks</th>
              <th className={`${th} text-right`}>Mobile</th>
              <th className={`${th} text-right`}>Web &amp; backend</th>
              <th className={`${th} w-32 text-right`}>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const total = addRanges(r.mobile, r.web);
              return (
                <tr key={r.item.key} className="border-t border-line/50">
                  <td className={`${td} tabular-nums text-muted`}>{r.item.key}</td>
                  <td className={`${td} font-medium text-fg`}>{r.item.name}</td>
                  <td className={`${td} text-fg`}>{r.waves || <span className="text-muted/60">—</span>}</td>
                  <td className={`${td} tabular-nums text-muted`}>{r.nums}</td>
                  <td className={num}>
                    <Weeks value={r.mobile} />
                  </td>
                  <td className={num}>
                    <Weeks value={r.web} />
                  </td>
                  <td className={`${td} text-right`}>
                    <div className="whitespace-nowrap font-semibold tabular-nums text-fg">
                      <Weeks value={total} />
                    </div>
                    <RangeBar value={total} max={max} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-line font-semibold text-fg">
              <td className={td} colSpan={4}>
                The infrastructure plan
              </td>
              <td className={num}>
                <Weeks value={mobile} />
              </td>
              <td className={num}>
                <Weeks value={web} />
              </td>
              <td className={num}>
                <Weeks value={addRanges(mobile, web)} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Section>
  );
}

function ByLayer({ tasks }: { tasks: PlanTask[] }) {
  const rows = IGNIS_LAYERS.map((_, i) => ({ n: i + 1, ...summarize(tasks.filter((t) => t.layer === i + 1)) }));
  const total = summarize(tasks);
  const max = Math.max(...rows.map((r) => r.rnd.high));

  return (
    <Section
      title="Effort by layer"
      intro="Where the work lands in the architecture. Person-weeks, low–high. On the bar, the solid part is the low estimate and the light part runs up to the high one."
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-[12.5px]">
          <thead>
            <tr className={head}>
              <th className={th}>Layer</th>
              <th className={`${th} text-right`}>Tasks</th>
              <th className={`${th} text-right`}>Mobile</th>
              <th className={`${th} text-right`}>Web &amp; backend</th>
              <th className={`${th} text-right`}>Infrastructure plan</th>
              <th className={`${th} text-right`}>Additional work</th>
              <th className={`${th} w-32 text-right`}>R&amp;D total</th>
              <th className={`${th} text-right`}>Other roles</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.n} className="border-t border-line/50">
                <td className={td}>
                  <span className="flex items-center gap-2 font-medium text-fg">
                    <LayerBadge n={r.n} />
                    {layerName(r.n)}
                  </span>
                </td>
                <td className={num}>
                  {r.tasks}
                  {r.done > 0 && <span className="text-muted"> · {r.done} done</span>}
                </td>
                <td className={num}>
                  <Weeks value={r.mobile} />
                </td>
                <td className={num}>
                  <Weeks value={r.web} />
                </td>
                <td className={num}>
                  <Weeks value={r.core} />
                </td>
                <td className={num}>
                  <Weeks value={r.extra} />
                </td>
                <td className={`${td} text-right`}>
                  <div className="whitespace-nowrap font-semibold tabular-nums text-fg">
                    <Weeks value={r.rnd} />
                  </div>
                  <RangeBar value={r.rnd} max={max} />
                </td>
                <td className={num}>
                  <Weeks value={r.other} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line font-semibold text-fg">
              <td className={td}>All layers</td>
              <td className={num}>
                {total.tasks}
                {total.done > 0 && <span className="font-normal text-muted"> · {total.done} done</span>}
              </td>
              <td className={num}>
                <Weeks value={total.mobile} />
              </td>
              <td className={num}>
                <Weeks value={total.web} />
              </td>
              <td className={num}>
                <Weeks value={total.core} />
              </td>
              <td className={num}>
                <Weeks value={total.extra} />
              </td>
              <td className={num}>
                <Weeks value={total.rnd} />
              </td>
              <td className={num}>
                <Weeks value={total.other} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Section>
  );
}

/* ============================== Timeline ============================== */

const wk = (n: number) => fmtWeeks(Math.round(n * 10) / 10);

export function TimelineView({ tasks }: { tasks: PlanTask[] }) {
  const total = summarize(tasks);
  const cases = scenarios(total.core);
  const plan = timeline(tasks);
  const span = Math.max(4, Math.ceil(plan.finish / 4) * 4);
  const ticks = Array.from({ length: span / 4 + 1 }, (_, i) => i * 4);
  const at = (week: number) => `${(week / span) * 100}%`;
  const landsAt = { low: "Low estimate", mid: "Midpoint", high: "High estimate" } as const;
  const legend = WAVES.filter((w) => plan.lanes.some((l) => l.bars.some((b) => b.parts.some((p) => p.wave === w.key))));
  // Three columns: the item, the weeks it runs, and the track the bar sits on.
  const row = "grid grid-cols-[10rem_minmax(0,1fr)_5.5rem] items-center gap-x-3 sm:grid-cols-[17rem_minmax(0,1fr)_6.5rem]";

  return (
    <div className="space-y-6">
      <Section
        title="Calendar view"
        intro={`How long the infrastructure plan takes (${fmtRange(total.core) || "0"} person-weeks of R&D), by how the estimate lands and how many engineers work in parallel. ${Math.round(CAPACITY * 100)}% of an engineer's week goes into the plan; the rest is review and coordination.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[12.5px]">
            <thead>
              <tr className={head}>
                <th className={th}>Scenario</th>
                <th className={th}>The estimate lands at</th>
                <th className={`${th} text-right`}>Person-weeks</th>
                <th className={`${th} text-right`}>Engineers in parallel</th>
                <th className={`${th} text-right`}>Calendar months</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c) => (
                <tr key={c.name} className="border-t border-line/50">
                  <td className={`${td} font-medium text-fg`}>{c.name}</td>
                  <td className={`${td} text-muted`}>{landsAt[c.at]}</td>
                  <td className={num}>{fmtWeeks(c.effort)}</td>
                  <td className={num}>{c.engineers}</td>
                  <td className={`${num} font-semibold`}>{c.months.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Expected timeline"
        intro="One developer per lane, each building the plan's items in order. A bar is as long as the midpoint of the item's estimate for that developer's role. It moves when a task's estimate, wave or plan item is edited."
      >
        {plan.finish > 0 ? (
          <>
            <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-fg">
              {legend.map((w) => (
                <li key={w.key} className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className={"h-2.5 w-2.5 rounded-[3px] " + (WAVE_HEX[w.key] ? "" : "bg-muted/60")}
                    style={{ background: WAVE_HEX[w.key] }}
                  />
                  {w.label}
                  <span className="text-muted">· {w.name}</span>
                </li>
              ))}
            </ul>

            <div className="overflow-x-auto">
              <div className="min-w-[640px] text-[12px] sm:min-w-[820px]">
                <div className={`${row} ${head} pb-1`}>
                  <span className="px-2 font-semibold">Plan item</span>
                  <span className="relative block h-4">
                    {ticks.map((t) => (
                      <span
                        key={t}
                        className="absolute top-0 -translate-x-1/2 font-semibold normal-case tracking-normal tabular-nums"
                        style={{ left: at(t) }}
                      >
                        {t === 0 ? "Week 0" : t}
                      </span>
                    ))}
                  </span>
                  <span className="px-2 text-right font-semibold">Weeks</span>
                </div>

                {plan.lanes.map((lane) => (
                  <div key={lane.label} className="border-t border-line">
                    <div className="px-2 pb-0.5 pt-2 text-[11px] font-semibold text-fg">
                      {lane.label}
                      {!lane.bars.length && <span className="font-normal text-muted"> · nothing estimated</span>}
                    </div>
                    {lane.bars.map((b) => (
                      <div
                        key={b.item}
                        className={`${row} border-t border-line/40 py-1`}
                        title={`${b.item} · ${b.name}: weeks ${wk(b.start)}–${wk(b.end)}, ${fmtRange(b.effort)} person-weeks, tasks ${b.tasks}`}
                      >
                        <span className="flex gap-2 px-2 leading-snug text-fg">
                          <span className="w-7 shrink-0 tabular-nums text-muted">{b.item}</span>
                          <span>
                            {b.name}
                            <span className="block text-[11px] tabular-nums text-muted">{b.tasks}</span>
                          </span>
                        </span>
                        <span className="relative block h-5">
                          {ticks.map((t) => (
                            <span key={t} aria-hidden className="absolute inset-y-0 w-px bg-line/60" style={{ left: at(t) }} />
                          ))}
                          <span
                            aria-hidden
                            className="absolute inset-y-0 w-px bg-fg/60"
                            style={{ left: at(plan.finish) }}
                          />
                          <span
                            className="absolute inset-y-1 flex gap-[2px] overflow-hidden rounded"
                            style={{ left: at(b.start), width: at(b.end - b.start) }}
                          >
                            {b.parts.map((p) => (
                              <span
                                key={p.wave}
                                className={WAVE_HEX[p.wave] ? "" : "bg-muted/60"}
                                style={{ flexGrow: p.weeks, flexBasis: 0, background: WAVE_HEX[p.wave] }}
                              />
                            ))}
                          </span>
                        </span>
                        <span className="px-2 text-right tabular-nums text-fg">
                          {wk(b.start)}–{wk(b.end)}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            <p className="mt-3 border-t border-line/60 pt-3 text-[12px] text-fg">
              <span className="font-semibold">Expected finish: about week {Math.round(plan.finish)}</span>
              <span className="text-muted"> — the end of the longest lane, marked by the line on the chart.</span>
            </p>
            <ul className="mt-1 space-y-1 text-[12px] text-muted">
              {plan.offLane.high > 0 && (
                <li>
                  {`Each lane counts its own role. ${fmtRange(plan.offLane)} person-weeks of the plan aren't on a lane: the work an item needs from the other role, such as the web and backend part of the mobile items.`}
                </li>
              )}
              {total.extra.high > 0 && (
                <li>
                  {`The additional work that makes the backlog tasks ready (${fmtRange(total.extra)} person-weeks) isn't on the timeline yet.`}
                </li>
              )}
            </ul>
          </>
        ) : (
          <p className="py-6 text-center text-[12px] text-muted">
            Nothing to schedule yet: no task counts in the infrastructure plan&apos;s estimate.
          </p>
        )}
      </Section>
    </div>
  );
}

/* ============================== Assumptions ============================== */

export function Assumptions() {
  return (
    <Section title="Assumptions" intro="What the plan's numbers rest on. From the Ignis infrastructure plan, R&D, 30 November 2026.">
      <ul className="max-w-4xl list-disc space-y-2 pl-5 text-[13px] leading-relaxed text-fg marker:text-muted">
        {ASSUMPTIONS.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </Section>
  );
}

