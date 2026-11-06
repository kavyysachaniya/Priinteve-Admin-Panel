import { IndianRupee, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { RevenueChart } from "@/components/dashboard/revenue-chart";
import { NeedsAttention } from "@/components/dashboard/needs-attention";
import { RecentTransactions } from "@/components/dashboard/recent-transactions";
import { OperationalWidgets } from "@/components/dashboard/operational-widgets";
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

export const metadata = { title: "Dashboard" };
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
import { WeeklyCompletedCard } from "@/components/tasks/weekly-completed-card";
import { isCompanySetupComplete } from "@/lib/services/branding";
import { getWeeklyCompletedCounts } from "@/lib/services/tasks";
import type { SessionUser } from "@/lib/auth/session";

async function WeeklyCompletedSection({ user }: { user: SessionUser }) {
  const weekly = await getWeeklyCompletedCounts(user);
  return <WeeklyCompletedCard thisWeek={weekly.thisWeek} lastWeek={weekly.lastWeek} />;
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
  const [summary, series, activity, attention, transactions, phase2Data, installer] = await Promise.all([
    canSeeFinance ? getSummaryCards() : null,
    canSeeFinance ? getRevenueExpenseSeries("30d") : null,
    canSeeFinance ? getRecentActivity(8) : null,
    canSeeInvoices ? getNeedsAttention() : null,
    canSeeFinance ? getRecentTransactions(8) : null,
    getDashboardPhase2Data(sessionUser),
    canUseDesktop ? getInstallerInfo() : Promise.resolve(null),
  ]);

  const today = greetingFor(new Date());

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={today.date}
        title={`${today.greeting}, ${sessionUser.name?.split(" ")[0] || "there"}`}
        description="Your follow-ups, money and work for today."
      />

      {installer && <DesktopAppCard version={installer.version} sizeBytes={installer.size} />}

      {/* Financial Stat Cards */}
      {summary && (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Revenue this month"
          value={formatCurrency(summary.revenuePaise)}
          changeLabel={changeLabel(summary.revenueChange.pct)}
          changeDirection={summary.revenueChange.direction}
          icon={IndianRupee}
        />
        <StatCard
          label="Expenses this month"
          value={formatCurrency(summary.expensesPaise)}
          changeLabel={changeLabel(summary.expensesChange.pct)}
          changeDirection={summary.expensesChange.direction}
          icon={TrendingDown}
        />
        <StatCard
          label="Net profit"
          value={formatCurrency(summary.netProfitPaise)}
          changeLabel={changeLabel(summary.netProfitChange.pct)}
          changeDirection={summary.netProfitChange.direction}
          icon={TrendingUp}
        />
        <StatCard
          label="Outstanding"
          value={formatCurrency(summary.outstandingPaise)}
          changeLabel="Across all unpaid invoices"
          changeDirection="neutral"
          icon={Wallet}
        />
      </div>
      )}

      <WeeklyCompletedSection user={sessionUser} />

      {/* Phase 2 Operational Highlights */}
      <OperationalWidgets {...phase2Data} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {series && (
          <div className="lg:col-span-2">
            <RevenueChart initialData={series} />
          </div>
        )}
        {attention && <NeedsAttention {...attention} />}
      </div>

      {transactions && activity && (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h3 className="mb-3 text-section-title">Recent transactions</h3>
          <RecentTransactions transactions={transactions} />
        </div>
        <div>
          <h3 className="mb-3 text-section-title">Activity</h3>
          <div className="rounded-xl border bg-card p-5">
            <ActivityTimeline items={activity} />
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
