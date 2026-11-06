import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  changeLabel,
  changeDirection,
  icon: Icon,
  className,
}: {
  label: string;
  value: string;
  /** e.g. "+12.5% from last month" */
  changeLabel?: string;
  changeDirection?: "up" | "down" | "neutral";
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border bg-card p-5", className)}>
      <div className="flex items-center justify-between">
        <p className="text-label text-muted-foreground">{label}</p>
        {Icon && <Icon className="size-4 text-muted-foreground" strokeWidth={1.75} />}
      </div>
      <p data-slot="money" className="mt-1.5 truncate font-serif text-[1.625rem] leading-tight tracking-[-0.01em] lining-nums tabular-nums" title={value}>{value}</p>
      {changeLabel && (
        <p
          className={cn(
            "mt-1.5 flex items-center gap-1 text-xs font-medium",
            changeDirection === "up" && "text-success",
            changeDirection === "down" && "text-destructive",
            changeDirection === "neutral" && "text-muted-foreground"
          )}
        >
          {changeDirection === "up" && <ArrowUpRight className="size-3.5" />}
          {changeDirection === "down" && <ArrowDownRight className="size-3.5" />}
          {changeLabel}
        </p>
      )}
    </div>
  );
}
