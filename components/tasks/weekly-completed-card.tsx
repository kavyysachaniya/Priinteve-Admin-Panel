import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";

export function WeeklyCompletedCard({ thisWeek, lastWeek }: { thisWeek: number; lastWeek: number }) {
  return (
    <Link href="/tasks/weekly" className="block max-w-sm rounded-lg transition hover:opacity-90" aria-label="Open weekly task history">
      <StatCard
        label="Tasks completed this week"
        value={String(thisWeek)}
        changeLabel={`${lastWeek} last week · resets Monday`}
        changeDirection={thisWeek > lastWeek ? "up" : thisWeek < lastWeek ? "down" : "neutral"}
        icon={CheckCircle2}
      />
    </Link>
  );
}
