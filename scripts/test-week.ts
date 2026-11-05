// Weeks run Monday to Sunday in the business time zone. No database needed.
import assert from "node:assert";
import { currentWeekKey, groupWeeklyCompleted, shiftWeek, weekKeyOf, weekRange } from "../lib/week";

const TZ = "Asia/Kolkata";
const ist = (s: string) => new Date(`${s}+05:30`);

assert.strictEqual(currentWeekKey(ist("2026-11-08T23:59:00"), TZ), "2026-11-02", "Sunday 23:59 IST is still the old week");
assert.strictEqual(currentWeekKey(ist("2026-11-09T00:00:00"), TZ), "2026-11-09", "Monday 00:00 IST starts a new week");
assert.strictEqual(currentWeekKey(new Date("2026-11-08T18:29:00Z"), TZ), "2026-11-02", "the server's UTC clock doesn't move the boundary");
assert.strictEqual(currentWeekKey(new Date("2026-11-08T18:30:00Z"), TZ), "2026-11-09");

const range = weekRange("2026-11-02", new Date("2026-11-05T00:00:00Z"), TZ);
assert.strictEqual(range.from.toISOString(), ist("2026-11-02T00:00:00").toISOString());
assert.strictEqual(range.to.toISOString(), ist("2026-11-09T00:00:00").toISOString(), "end is exclusive");

assert.strictEqual(shiftWeek("2026-11-02", -1), "2026-10-26");
assert.strictEqual(shiftWeek("2026-12-28", 1), "2027-01-04", "crosses a year");

const now = ist("2026-11-05T12:00:00");
assert.strictEqual(weekKeyOf("2026-11-04", now, TZ), "2026-11-02", "any date maps to its Monday");
for (const bad of [undefined, "", "garbage", "2026-13-40"]) {
  assert.strictEqual(weekKeyOf(bad, now, TZ), "2026-11-02", `${bad} falls back to this week`);
}

assert.strictEqual(weekKeyOf("2030-01-07", now, TZ), "2026-11-02", "future weeks fall back to this week");
assert.strictEqual(weekKeyOf("2026-02-31", now, TZ), "2026-11-02", "dates that don't exist fall back to this week");

const justAfterMidnight = ist("2026-11-02T00:10:00");
const onBoundary = groupWeeklyCompleted([{ id: "x", title: "X", completedAt: justAfterMidnight, assignedTo: null, project: null }], { includePeople: false });
assert.strictEqual(onBoundary.byProject[0].tasks[0].completedOn, "2026-11-02", "completion day is in India time, even on a UTC server");

const rows = [
  { id: "1", title: "A", completedAt: now, assignedTo: { id: "u1", name: "Asha" }, project: { id: "p1", name: "Alpha" } },
  { id: "2", title: "B", completedAt: now, assignedTo: { id: "u1", name: "Asha" }, project: { id: "p2", name: "Beta" } },
  { id: "3", title: "C", completedAt: now, assignedTo: null, project: null },
];
const staff = groupWeeklyCompleted(rows, { includePeople: true });
assert.deepStrictEqual(staff.byPerson.map((g) => [g.name, g.tasks.length]), [["Asha", 2], ["Unassigned", 1]], "largest group first");
assert.deepStrictEqual(staff.byProject.map((g) => g.name).sort(), ["Alpha", "Beta", "No project"]);

const client = groupWeeklyCompleted(rows, { includePeople: false });
assert.deepStrictEqual(client.byPerson, [], "clients get no per-person breakdown");
assert(!JSON.stringify(client).includes("Asha"), "client data has no staff names");

console.log("PASS: test-week");
