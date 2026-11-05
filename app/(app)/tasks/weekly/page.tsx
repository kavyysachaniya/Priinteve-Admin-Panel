export const dynamic = "force-dynamic";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { getWeeklyCompletedReport } from "@/lib/services/tasks";
import { formatDate } from "@/lib/format";
import { currentWeekKey, dayKeyToDate, shiftWeek, weekKeyOf, weekLastDay, type WeeklyGroup } from "@/lib/week";

export const metadata = { title: "Weekly Task History" };

function GroupCard({ title, groups }: { title: string; groups: WeeklyGroup[] }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        {groups.map((group) => (
          <div key={group.id}>
            <p className="font-medium">
              {group.name} <span className="font-normal text-muted-foreground">· {group.tasks.length}</span>
            </p>
            <ul className="mt-1.5 space-y-1">
              {group.tasks.map((task) => (
                <li key={task.id} className="flex items-baseline justify-between gap-3 text-xs">
                  <Link href={`/tasks/${task.id}`} className="min-w-0 truncate text-primary hover:underline">
                    {task.title}
                  </Link>
                  <span className="shrink-0 text-muted-foreground">{task.completedOn ? formatDate(dayKeyToDate(task.completedOn)) : "—"}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export default async function WeeklyTaskHistoryPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const user = await requireAuth();
  const params = await searchParams;
  const week = weekKeyOf(params.week);
  const isCurrent = week === currentWeekKey();
  const report = await getWeeklyCompletedReport(week, user);

  return (
    <div className="space-y-6">
      <PageHeader
        backHref="/tasks"
        title="Weekly Task History"
        description={`Tasks completed ${formatDate(dayKeyToDate(week))} to ${formatDate(dayKeyToDate(weekLastDay(week)))}: ${report.total}, against ${report.lastWeekTotal} the week before.`}
        actions={
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={`/tasks/weekly?week=${shiftWeek(week, -1)}`}>
                <ChevronLeft className="mr-1 size-4" /> Previous week
              </Link>
            </Button>
            {isCurrent ? (
              <Button size="sm" variant="outline" disabled>
                Next week <ChevronRight className="ml-1 size-4" />
              </Button>
            ) : (
              <Button asChild size="sm" variant="outline">
                <Link href={`/tasks/weekly?week=${shiftWeek(week, 1)}`}>
                  Next week <ChevronRight className="ml-1 size-4" />
                </Link>
              </Button>
            )}
          </div>
        }
      />

      {report.total === 0 ? (
        <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">No tasks were completed this week.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <GroupCard title="By project" groups={report.byProject} />
          {report.byPerson.length > 0 && <GroupCard title="By person" groups={report.byPerson} />}
        </div>
      )}
    </div>
  );
}
