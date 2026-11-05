// Weekly completed tasks: board column, counts and history for each role.
// Writes to the database in .env and removes its data afterwards; use a Neon branch.
import assert from "node:assert";
import { prisma } from "../lib/prisma";
import * as taskService from "../lib/services/tasks";
import { currentWeekKey, shiftWeek, weekRange } from "../lib/week";
import type { SessionUser } from "../lib/auth/session";

const ts = Date.now();

async function run() {
  const ids = { users: [] as string[], customers: [] as string[], projects: [] as string[] };
  try {
    const customer = await prisma.customer.create({ data: { type: "BUSINESS", name: `Weekly ${ts}`, phone: `6${String(ts).slice(-9)}`, status: "ACTIVE" } });
    ids.customers.push(customer.id);
    const mk = async (name: string, role: "ADMIN" | "EMPLOYEE" | "CLIENT", customerId?: string): Promise<SessionUser> => {
      const u = await prisma.user.create({ data: { name, email: `${name}-${ts}@example.com`.toLowerCase(), role, status: "ACTIVE", customerId } });
      ids.users.push(u.id);
      return { id: u.id, name: u.name, email: u.email, role, customerId };
    };
    const admin = await mk(`Admin${ts}`, "ADMIN");
    const assigned = await mk(`Assigned${ts}`, "EMPLOYEE");
    const outsider = await mk(`Outsider${ts}`, "EMPLOYEE");
    const client = await mk(`Client${ts}`, "CLIENT", customer.id);

    const project = await prisma.project.create({ data: { name: `Weekly project ${ts}`, customerId: customer.id } });
    ids.projects.push(project.id);
    await prisma.projectAssignment.create({ data: { projectId: project.id, employeeId: assigned.id, assignedById: admin.id } });

    const week = currentWeekKey();
    const thisWeek = weekRange(week);
    const lastWeek = weekRange(shiftWeek(week, -1));
    const twoWeeksAgo = weekRange(shiftWeek(week, -2));
    const at = (r: { from: Date }) => new Date(r.from.getTime() + 3600000);
    const mkTask = (title: string, data: object) =>
      prisma.task.create({ data: { title: `${title} ${ts}`, projectId: project.id, assignedToId: assigned.id, ...data } });

    const open = await mkTask("Open", { status: "TODO" });
    const doneNow = await mkTask("Done now", { status: "COMPLETED", completedAt: at(thisWeek), clientVisible: true });
    const doneHidden = await mkTask("Done unshared", { status: "COMPLETED", completedAt: at(thisWeek) });
    const doneLastWeek = await mkTask("Done last week", { status: "COMPLETED", completedAt: at(lastWeek), clientVisible: true });
    const doneOld = await mkTask("Done old", { status: "COMPLETED", completedAt: at(twoWeeksAgo) });
    const doneNoDate = await mkTask("Done without a date", { status: "COMPLETED", completedAt: null });

    const board = (await taskService.listTasksForBoard({ projectId: project.id }, admin)).map((t) => t.id);
    assert(board.includes(open.id), "open tasks stay on the board");
    assert(board.includes(doneNow.id), "tasks completed this week show");
    for (const old of [doneLastWeek, doneOld, doneNoDate]) assert(!board.includes(old.id), `${old.title} leaves the board`);

    const list = await taskService.listTasks({ projectId: project.id, status: "COMPLETED" }, admin);
    assert(list.tasks.some((t) => t.id === doneOld.id), "older tasks stay in the list view");
    assert(await prisma.task.findUnique({ where: { id: doneOld.id } }), "older tasks aren't deleted");

    const countsFor = async (user: SessionUser) => {
      const c = await taskService.getWeeklyCompletedCounts(user, { projectId: project.id });
      return [c.thisWeek, c.lastWeek];
    };
    assert.deepStrictEqual(await countsFor(admin), [2, 1], "admin counts everything");
    assert.deepStrictEqual(await countsFor(client), [1, 1], "client counts shared tasks only");

    const adminReport = await taskService.getWeeklyCompletedReport(week, admin, { projectId: project.id });
    assert.strictEqual(adminReport.total, 2);
    assert.strictEqual(adminReport.lastWeekTotal, 1);
    assert.strictEqual(adminReport.byPerson[0].name, assigned.name, "staff see the per-person breakdown");

    const clientReport = await taskService.getWeeklyCompletedReport(week, client, { projectId: project.id });
    assert.strictEqual(clientReport.total, 1, "client report has shared tasks only");
    assert.deepStrictEqual(clientReport.byPerson, [], "client report has no per-person breakdown");
    const clientJson = JSON.stringify(clientReport);
    assert(!clientJson.includes(assigned.name), "client report has no staff names");
    assert(!clientJson.includes(doneHidden.title), "client report hides unshared tasks");

    const pastReport = await taskService.getWeeklyCompletedReport(shiftWeek(week, -2), admin, { projectId: project.id });
    assert.deepStrictEqual(pastReport.byProject[0].tasks.map((t) => t.id), [doneOld.id], "past weeks can be opened");

    const outsiderReport = await taskService.getWeeklyCompletedReport(week, outsider);
    assert(!JSON.stringify(outsiderReport).includes(doneNow.title), "employees see only tasks they can already see");

    await taskService.toggleTaskStatus(doneNow.id, admin);
    assert.strictEqual((await taskService.getWeeklyCompletedCounts(admin, { projectId: project.id })).thisWeek, 1, "reopening removes a task from its week");

    console.log("PASS: test-weekly-tasks");
  } finally {
    await prisma.activityLog.deleteMany({ where: { projectId: { in: ids.projects } } });
    await prisma.project.deleteMany({ where: { id: { in: ids.projects } } });
    await prisma.user.deleteMany({ where: { id: { in: ids.users } } });
    await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
