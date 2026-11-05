import { isDateKey, resolveRange, TIMESHEET_TZ, type DateRange } from "@/lib/timesheet";

// Weeks run Monday to Sunday in the business time zone, and are named by their Monday (YYYY-MM-DD).
// "This week" is worked out when a page loads, so nothing has to run on Monday morning.
// No database access, so these are tested offline (scripts/test-week.ts).

const DAY_MS = 86_400_000;
const utcDay = (key: string) => Date.parse(`${key}T00:00:00Z`);
const toKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function currentWeekKey(now = new Date(), tz = TIMESHEET_TZ): string {
  return resolveRange("this_week", {}, now, tz).fromKey;
}

/** The week containing `raw` (any date), or this week if `raw` isn't a real date. */
export function weekKeyOf(raw: string | null | undefined, now = new Date(), tz = TIMESHEET_TZ): string {
  if (!raw || !isDateKey(raw) || toKey(utcDay(raw)) !== raw) return currentWeekKey(now, tz);
  const weekday = (new Date(utcDay(raw)).getUTCDay() + 6) % 7; // Monday = 0
  return toKey(utcDay(raw) - weekday * DAY_MS);
}

export function shiftWeek(weekKey: string, weeks: number): string {
  return toKey(utcDay(weekKey) + weeks * 7 * DAY_MS);
}

/** Start is inclusive and end is exclusive. */
export function weekRange(weekKey: string, now = new Date(), tz = TIMESHEET_TZ): DateRange {
  return resolveRange("custom", { from: weekKey, to: toKey(utcDay(weekKey) + 6 * DAY_MS) }, now, tz);
}

interface CompletedTaskRow {
  id: string;
  title: string;
  completedAt: Date | null;
  assignedTo: { id: string; name: string } | null;
  project: { id: string; name: string } | null;
}

export interface WeeklyTask {
  id: string;
  title: string;
  completedAt: string | null;
  projectName: string | null;
}

export interface WeeklyGroup {
  id: string;
  name: string;
  tasks: WeeklyTask[];
}

function groupBy(tasks: CompletedTaskRow[], keyOf: (t: CompletedTaskRow) => { id: string; name: string }): WeeklyGroup[] {
  const groups = new Map<string, WeeklyGroup>();
  for (const t of tasks) {
    const { id, name } = keyOf(t);
    const group = groups.get(id) ?? { id, name, tasks: [] };
    group.tasks.push({
      id: t.id,
      title: t.title,
      completedAt: t.completedAt?.toISOString() ?? null,
      projectName: t.project?.name ?? null,
    });
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name));
}

/** Groups a week's completed tasks. `includePeople: false` (clients) leaves out every staff name. */
export function groupWeeklyCompleted(tasks: CompletedTaskRow[], options: { includePeople: boolean }) {
  return {
    byProject: groupBy(tasks, (t) => t.project ?? { id: "__none__", name: "No project" }),
    byPerson: options.includePeople ? groupBy(tasks, (t) => t.assignedTo ?? { id: "__none__", name: "Unassigned" }) : [],
  };
}
