import { cn } from "@/lib/utils";

export interface StripStat {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "good" | "bad";
}

/** Key figures in one calm row, instead of a stack of same-weight cards. Amounts never get cut off. */
export function StatStrip({ stats, className }: { stats: StripStat[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 divide-border rounded-xl border bg-card lg:flex lg:divide-x", className)}>
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-0 flex-1 px-4 py-4 sm:px-5">
          <dt className="text-label text-muted-foreground">{stat.label}</dt>
          <dd data-slot="money" className="mt-1 text-xl font-semibold tracking-tight tabular-nums wrap-anywhere sm:text-figure">{stat.value}</dd>
          {stat.hint && (
            <dd
              className={cn(
                "mt-0.5 text-caption text-muted-foreground",
                stat.tone === "good" && "text-success",
                stat.tone === "bad" && "text-destructive",
              )}
            >
              {stat.hint}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
