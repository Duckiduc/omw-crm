import { Bar, BarChart, CartesianGrid, Label, Pie, PieChart, Rectangle, XAxis, YAxis, type BarShapeProps } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { Segment, WeekSummary } from "@/lib/dashboard";

const ACTIVITY_CONFIG = {
  completed: { label: "Completed", color: "var(--info)" },
  open: { label: "Open", color: "var(--chart-neutral)" },
  overdue: { label: "Overdue", color: "var(--alert)" },
} satisfies ChartConfig;

const AXIS_TICK = { fill: "var(--muted-foreground)" };

/** Rounded block with a small gap beneath it, so stacked blocks stay distinct. */
function Block(props: BarShapeProps) {
  const height = Math.max(Number(props.height) - 3, 0);
  return <Rectangle {...props} height={height} radius={Math.min(6, height / 2)} />;
}

export function ActivityWeeksChart({ weeks }: { weeks: WeekSummary[] }) {
  return (
    <figure>
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="text-sm font-semibold">Activities by week due</span>
        <span className="text-muted-foreground flex gap-3 text-xs">
          {Object.values(ACTIVITY_CONFIG).map((item) => (
            <span key={item.label} className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: item.color }} />
              {item.label}
            </span>
          ))}
        </span>
      </figcaption>
      <ChartContainer config={ACTIVITY_CONFIG} className="aspect-auto h-44 w-full">
        <BarChart data={weeks} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} tickMargin={8} interval={0} />
          <YAxis tick={AXIS_TICK} width={24} allowDecimals={false} tickLine={false} axisLine={false} tickCount={4} />
          <ChartTooltip
            cursor={{ fill: "var(--panel)", radius: 12 }}
            content={<ChartTooltipContent className="bg-popover rounded-xl" />}
          />
          <Bar dataKey="completed" stackId="week" fill="var(--color-completed)" maxBarSize={40} shape={Block} />
          <Bar dataKey="open" stackId="week" fill="var(--color-open)" maxBarSize={40} shape={Block} />
          <Bar dataKey="overdue" stackId="week" fill="var(--color-overdue)" maxBarSize={40} shape={Block} />
        </BarChart>
      </ChartContainer>
    </figure>
  );
}

export function ShareDonut({ title, segments }: { title: string; segments: Segment[] }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const shown = segments.filter((s) => s.value > 0).map((s) => ({ ...s, fill: s.color }));
  const several = shown.length > 1;
  return (
    <figure className="flex items-center gap-6">
      <ChartContainer config={{}} className="aspect-square h-36 shrink-0">
        <PieChart>
          {several && <ChartTooltip content={<ChartTooltipContent hideLabel className="bg-popover rounded-xl" />} />}
          <Pie
            data={total > 0 ? shown : [{ label: "None", value: 1, fill: "var(--muted)" }]}
            dataKey="value"
            nameKey="label"
            innerRadius="74%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            paddingAngle={several ? 4 : 0}
            cornerRadius={several ? 6 : 0}
            stroke="none"
          >
            <Label value={total} position="center" className="fill-foreground text-2xl font-bold" />
          </Pie>
        </PieChart>
      </ChartContainer>
      <div className="min-w-0 flex-1">
        <figcaption className="mb-2 text-sm font-semibold">{title}</figcaption>
        <ul className="grid gap-1.5 text-sm">
          {segments.map((s) => (
            <li key={s.label} className="flex items-center gap-2">
              <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="text-muted-foreground flex-1">{s.label}</span>
              <span className="font-medium tabular-nums">{s.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

export default function GlanceCharts({
  weeks,
  shareTitle,
  segments,
}: {
  weeks: WeekSummary[];
  shareTitle: string;
  segments: Segment[];
}) {
  return (
    <div className="grid gap-7">
      <ActivityWeeksChart weeks={weeks} />
      <ShareDonut title={shareTitle} segments={segments} />
    </div>
  );
}
