import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { StatStrip } from "@/components/shared/stat-strip";
import { RevenueChart } from "@/components/dashboard/revenue-chart";
import { NeedsAttention } from "@/components/dashboard/needs-attention";
import { RecentTransactions } from "@/components/dashboard/recent-transactions";
import { ActivityTimeline } from "@/components/shared/activity-timeline";
import {
  getSummaryCards,
  getRevenueExpenseSeries,
  getRecentActivity,
  getNeedsAttention,
  getRecentTransactions,
  getDashboardPhase2Data,
} from "@/lib/services/dashboard";
import { formatCurrency } from "@/lib/money";
import { TIMESHEET_TZ } from "@/lib/timesheet";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

/** Greeting and date in the business time zone, so a server elsewhere doesn't say "Good evening" at 9 am. */
function greetingFor(now: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TIMESHEET_TZ, hour: "numeric", hourCycle: "h23" }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: TIMESHEET_TZ, weekday: "long", day: "numeric", month: "long" }).format(now);
  return { greeting, date };
}

function changeLabel(pct: number | null, suffix = "from last month") {
  if (pct === null) return `New this month`;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}% ${suffix}`;
}

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { roleHasPermission } from "@/lib/auth/permissions";
import { getInstallerInfo } from "@/lib/services/companion/installer";
import { DesktopAppCard } from "@/components/dashboard/desktop-app-card";
import { isCompanySetupComplete } from "@/lib/services/branding";
import { getWeeklyCompletedCounts } from "@/lib/services/tasks";

function tone(direction: "up" | "down" | "neutral") {
  return direction === "up" ? ("good" as const) : direction === "down" ? ("bad" as const) : ("default" as const);
}

function GlanceRow({ href, label, value, hint }: { href: string; label: string; value: number; hint?: string }) {
  return (
    <Link href={href} className="flex items-baseline justify-between gap-3 px-5 py-3 transition-colors hover:bg-muted">
      <dt className="min-w-0 truncate text-muted-foreground">{label}</dt>
      <dd className="shrink-0 text-right">
        <span className="font-semibold tabular-nums">{value}</span>
        {hint && <span className="ml-2 text-caption text-muted-foreground">{hint}</span>}
      </dd>
    </Link>
  );
}

export default async function DashboardPage() {
  const sessionUser = await getSession();
  if (sessionUser?.role === "CLIENT") {
    redirect("/projects");
  }
  // First sign-in for a new company: finish setup before anything else.
  if (sessionUser && roleHasPermission(sessionUser.role, "settings:edit") && !(await isCompanySetupComplete())) {
    redirect("/setup");
  }

  if (!sessionUser) redirect("/login");

  // Money and the company-wide activity log are for people who can open Finance.
  const canSeeFinance = roleHasPermission(sessionUser.role, "finance:view");
  const canSeeInvoices = roleHasPermission(sessionUser.role, "invoices:view");
  const canUseDesktop = roleHasPermission(sessionUser.role, "companion:use");
  const [summary, series, activity, attention, transactions, phase2Data, installer, weekly] = await Promise.all([
    canSeeFinance ? getSummaryCards() : null,
    canSeeFinance ? getRevenueExpenseSeries("30d") : null,
    canSeeFinance ? getRecentActivity(8) : null,
    canSeeInvoices ? getNeedsAttention() : null,
    canSeeFinance ? getRecentTransactions(8) : null,
    getDashboardPhase2Data(sessionUser),
    canUseDesktop ? getInstallerInfo() : Promise.resolve(null),
    getWeeklyCompletedCounts(sessionUser),
  ]);

  const today = greetingFor(new Date());

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={today.date}
        title={`${today.greeting}, ${sessionUser.name?.split(" ")[0] || "there"}`}
      />

      {summary && (
        <StatStrip
          stats={[
            { label: "Revenue this month", value: formatCurrency(summary.revenuePaise), hint: changeLabel(summary.revenueChange.pct), tone: tone(summary.revenueChange.direction) },
            { label: "Expenses this month", value: formatCurrency(summary.expensesPaise), hint: changeLabel(summary.expensesChange.pct) },
            { label: "Net profit", value: formatCurrency(summary.netProfitPaise), hint: changeLabel(summary.netProfitChange.pct), tone: tone(summary.netProfitChange.direction) },
            { label: "Outstanding", value: formatCurrency(summary.outstandingPaise), hint: "Across unpaid invoices" },
          ]}
        />
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <NeedsAttention
            overdueInvoices={attention?.overdueInvoices}
            pendingQuotations={attention?.pendingQuotations}
            unpaidInvoices={attention?.unpaidInvoices}
            todayTasks={phase2Data.todayTasks}
          />
          {series && <RevenueChart initialData={series} />}
          {transactions && (
            <section>
              <h2 className="mb-3 text-section-title">Recent transactions</h2>
              <RecentTransactions transactions={transactions} />
            </section>
          )}
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl border bg-card">
            <h2 className="border-b px-5 py-3.5 text-section-title">This week</h2>
            <dl className="divide-y text-sm">
              <GlanceRow href="/tasks/weekly" label="Tasks completed" value={weekly.thisWeek} hint={`${weekly.lastWeek} last week`} />
              {roleHasPermission(sessionUser.role, "production:view") && <GlanceRow href="/production" label="Jobs in production" value={phase2Data.pendingProductionCount} />}
              {roleHasPermission(sessionUser.role, "deliveries:view") && <GlanceRow href="/deliveries" label="Deliveries today" value={phase2Data.deliveriesTodayCount} />}
            </dl>
          </section>
          {activity && (
            <section className="rounded-xl border bg-card p-5">
              <h2 className="mb-4 text-section-title">Activity</h2>
              <ActivityTimeline items={activity} />
            </section>
          )}
          {installer && <DesktopAppCard version={installer.version} sizeBytes={installer.size} />}
        </aside>
      </div>
    </div>
  );
}
