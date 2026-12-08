import { IGNIS_LAYERS } from "@/lib/ignisFrames";
import { PLAN_ITEMS, WAVES, fmtRange, type ItemRef, type Range, type WaveKey } from "@/lib/taskPlan";

/* Small pieces the step 4 views share: the task list and the plan's summaries. */

export const layerName = (n: number) => IGNIS_LAYERS[n - 1]?.name ?? "Out of the plan";
export const waveDef = (w: WaveKey) => WAVES.find((x) => x.key === w)!;
export const itemName = (i: ItemRef) => PLAN_ITEMS.find((x) => x.key === i)?.name ?? "";
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The three waves that carry work, on the timeline: the project's categorical
 * palette, slots 1–3 (as on the stages in src/lib/buildingBlocks.ts). Always next
 * to the wave's name — never the only thing that tells waves apart.
 */
export const WAVE_HEX: Partial<Record<WaveKey, string>> = { A: "#2a78d6", B: "#d95926", C: "#199e70" };

export const TAG = "inline-flex items-center rounded border px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide";

/** A layer's number, the same on the summaries and on the task groups. */
export function LayerBadge({ n }: { n: number }) {
  return (
    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-line bg-bg text-[11px] font-semibold tabular-nums text-fg">
      {n}
    </span>
  );
}

/** Person-weeks as a low–high range, or a dash when there are none. */
export function Weeks({ value }: { value: Range }) {
  return <>{fmtRange(value) || <span className="text-muted/60">—</span>}</>;
}

/** A card on the page, with its heading and a line on how to read it. */
export function Section({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-card/40 p-4 sm:p-5">
      <div className="mb-3">
        <h2 className="text-base font-semibold text-fg">{title}</h2>
        {intro && <p className="max-w-3xl text-[12px] text-muted">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

/** A range as a bar against the largest one: solid up to the low estimate, light up to the high. */
export function RangeBar({ value, max }: { value: Range; max: number }) {
  const width = (v: number) => (max ? `${(v / max) * 100}%` : 0);
  return (
    <div className="relative mt-1 h-1 overflow-hidden rounded-full bg-line/60" aria-hidden>
      <div className="absolute inset-y-0 left-0 rounded-full bg-accent/40" style={{ width: width(value.high) }} />
      <div className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: width(value.low) }} />
    </div>
  );
}
