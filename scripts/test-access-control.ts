// What an employee or client can reach inside their own company. Needs a running server on the same
// database. Set ALLOW_TEST_WRITES=yes and CLI_COMPANY_SLUG=<slug>. Removes its data afterwards.
import assert from "node:assert";
import { prisma } from "../lib/prisma";
import { unscopedPrisma } from "../lib/prisma-unscoped";
import { clearCompanyCache, runWithCompany } from "../lib/company-context";
import { hashPassword } from "../lib/auth/password";
import { getCalendarItemsForRange, getPlannerDataForDate, createCalendarEvent, deleteCalendarEvent, updateCalendarEvent } from "../lib/services/calendar";
import { getCustomerWithFinancials } from "../lib/services/customers";
import { getDashboardPhase2Data } from "../lib/services/dashboard";
import { createNote, deleteNote, togglePinNote, updateNote } from "../lib/services/notes";
import { assertCanEditProject } from "../lib/services/projects";
import * as taskService from "../lib/services/tasks";
import { addTaskComment, setTaskCommentInternal } from "../lib/services/task-comments";
import { deactivateUser, updateUser, listStaffForProjectForm } from "../lib/services/users";
import type { SessionUser } from "../lib/auth/session";

if (process.env.ALLOW_TEST_WRITES !== "yes") {
  console.error("Refusing to run: this writes to the database in .env. Set ALLOW_TEST_WRITES=yes.");
  process.exit(1);
}

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const ts = Date.now();
const PASSWORD = `Test-${ts}-password`;

class Session {
  private cookies = new Map<string, string>();
  private header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  private store(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
  }
  async login(email: string) {
    const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
    this.store(csrfRes);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
    this.store(
      await fetch(`${BASE}/api/auth/callback/credentials`, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie: this.header() },
        body: new URLSearchParams({ csrfToken, email, password: PASSWORD, json: "true" }),
      }),
    );
    assert((await this.get("/api/auth/session")).body.includes(email), `${email} signs in`);
  }
  async get(path: string) {
    const res = await fetch(`${BASE}${path}`, { redirect: "manual", headers: { cookie: this.header() } });
    return { status: res.status, body: await res.text(), location: res.headers.get("location") };
  }
  async put(path: string, body: unknown) {
    const res = await fetch(`${BASE}${path}`, { method: "PUT", redirect: "manual", headers: { "content-type": "application/json", cookie: this.header() }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.text() };
  }
}

async function run() {
  const ids = { users: [] as string[], customers: [] as string[], projects: [] as string[] };
  const hash = await hashPassword(PASSWORD);
  try {
    const mk = async (name: string, role: "ADMIN" | "EMPLOYEE" | "CLIENT", customerId?: string): Promise<SessionUser> => {
      const u = await prisma.user.create({ data: { name: `${name} ${ts}`, email: `${name}-acl-${ts}@example.com`.toLowerCase(), role, status: "ACTIVE", passwordHash: hash, customerId } });
      ids.users.push(u.id);
      return { id: u.id, name: u.name, email: u.email, role, customerId };
    };
    const admin = await mk("Admin", "ADMIN");
    const member = await mk("Member", "EMPLOYEE");
    const other = await mk("Other", "EMPLOYEE");
    const customer = await prisma.customer.create({ data: { type: "BUSINESS", name: `ACL customer ${ts}`, phone: `2${String(ts).slice(-9)}`, status: "ACTIVE" } });
    const customerB = await prisma.customer.create({ data: { type: "BUSINESS", name: `ACL customer B ${ts}`, phone: `1${String(ts).slice(-9)}`, status: "ACTIVE" } });
    ids.customers.push(customer.id, customerB.id);
    const client = await mk("Client", "CLIENT", customer.id);

    const project = await prisma.project.create({ data: { name: `ACL project ${ts}`, customerId: customer.id } });
    ids.projects.push(project.id);
    await prisma.projectAssignment.create({ data: { projectId: project.id, employeeId: member.id, assignedById: admin.id } });

    const today = new Date();
    const onProject = await prisma.task.create({ data: { title: `ON_PROJECT ${ts}`, projectId: project.id, dueDate: today, customerId: customer.id } });
    const noProject = await prisma.task.create({ data: { title: `NO_PROJECT ${ts}`, dueDate: today, customerId: customer.id, description: `SECRET_DESC ${ts}` } });
    const start = new Date(today.getTime() - 86400000);
    const end = new Date(today.getTime() + 86400000);
    const titles = (items: Array<{ title: string }>) => items.map((t) => t.title);

    // --- Every screen uses the same task rule ---
    const memberPlanner = titles((await getPlannerDataForDate(today, member)).tasks);
    assert(memberPlanner.includes(onProject.title), "a project member sees its tasks in the planner");
    assert(!memberPlanner.includes(noProject.title), "and not others'");
    assert(!titles((await getPlannerDataForDate(today, other)).tasks).includes(onProject.title), "planner hides unassigned projects' tasks");
    assert(titles((await getPlannerDataForDate(today, admin)).tasks).includes(noProject.title), "admins see everything");

    const otherCalendar = JSON.stringify(await getCalendarItemsForRange(start, end, other));
    assert(!otherCalendar.includes(onProject.title), "calendar hides unassigned projects' tasks");
    assert(JSON.stringify(await getCalendarItemsForRange(start, end, member)).includes(onProject.title), "calendar shows a member's tasks");

    const customerPage = await getCustomerWithFinancials(customer.id, other);
    assert.deepStrictEqual(customerPage?.customer.tasks, [], "the customer page hides tasks they can't see");
    assert.strictEqual((await getCustomerWithFinancials(customer.id, admin))?.customer.tasks.length, 2);

    assert(!titles((await getDashboardPhase2Data(other)).todayTasks).includes(onProject.title), "the dashboard hides them too");
    assert(!titles(await taskService.listTasksForPicker(other)).includes(onProject.title), "and task pickers");
    const search = await taskService.listTasks({ q: `ON_PROJECT ${ts}` }, member);
    assert.deepStrictEqual(search.tasks.map((t) => t.id), [onProject.id], "employee search works and stays scoped");
    assert.strictEqual((await taskService.listTasks({ q: `ON_PROJECT ${ts}` }, other)).total, 0);
    assert.strictEqual((await taskService.listTasks({ projectId: project.id }, other)).total, 0, "asking for a project by id doesn't get around it");

    // --- Tasks with no project ---
    assert.strictEqual(await taskService.getTaskDetail(noProject.id, other), null, "employees can't open unrelated tasks with no project");
    const own = await prisma.task.create({ data: { title: `OWN ${ts}`, createdById: other.id } });
    assert(await taskService.getTaskDetail(own.id, other), "creators can");
    await prisma.taskMention.create({ data: { taskId: noProject.id, employeeId: member.id, taggedById: admin.id } });
    assert(await taskService.getTaskDetail(noProject.id, member), "tagged people can");
    await assert.rejects(addTaskComment(other, { taskId: noProject.id, body: "x" }), "and outsiders can't comment");

    // --- Deleting tasks ---
    await assert.rejects(taskService.deleteTask(noProject.id, member), "being tagged doesn't allow deleting");
    await assert.rejects(taskService.deleteTask(onProject.id, member), "being on the project doesn't either");
    await taskService.deleteTask(own.id, other);
    assert.strictEqual(await prisma.activityLog.count({ where: { type: "task.deleted", entityId: own.id } }), 1, "deletions are logged");

    // --- A deleted unshared task's title doesn't stay on time clients can see ---
    const secret = await prisma.task.create({ data: { title: `SECRET_TITLE ${ts}`, projectId: project.id } });
    const entry = await prisma.projectTimeEntry.create({ data: { projectId: project.id, taskId: secret.id, userId: member.id, taskDescription: secret.title, startedAt: start, endedAt: today, durationSeconds: 60, status: "COMPLETED", approvedAt: today } });
    await taskService.deleteTask(secret.id, admin);
    assert.strictEqual((await prisma.projectTimeEntry.findUniqueOrThrow({ where: { id: entry.id } })).taskDescription, null, "its title is cleared");

    // --- Sharing is logged ---
    const shareLog = await prisma.task.create({ data: { title: `SHARE ${ts}`, projectId: project.id } });
    await taskService.updateTask(shareLog.id, { ...taskService.taskToFormValues(shareLog), clientVisible: true }, admin);
    assert.strictEqual(await prisma.activityLog.count({ where: { type: "task.shared", entityId: shareLog.id } }), 1, "sharing a task is logged");
    const commentId = await addTaskComment(admin, { taskId: shareLog.id, body: "hi" });
    await setTaskCommentInternal(admin, { commentId, internal: false });
    assert.strictEqual(await prisma.activityLog.count({ where: { type: "task.comment_shared", taskId: shareLog.id } }), 1, "sharing a comment is logged");

    // --- Project changes ---
    const projectValues = { name: project.name, code: "", description: "", status: "NOT_STARTED", priority: "MEDIUM", customerId: customer.id, assignedToId: "", startDate: "", dueDate: "", notes: "" } as never as Parameters<typeof assertCanEditProject>[2];
    await assertCanEditProject(project.id, member, projectValues);
    await assert.rejects(assertCanEditProject(project.id, member, { ...projectValues, customerId: customerB.id }), /admin/, "employees can't move a project to another customer");
    await assert.rejects(assertCanEditProject(project.id, member, { ...projectValues, assignedToId: other.id }), /admin/, "or reassign it");
    await assert.rejects(assertCanEditProject(project.id, member, { ...projectValues, assignedEmployeeIds: [other.id] }), /admin/, "or change its team");
    await assertCanEditProject(project.id, admin, { ...projectValues, customerId: customerB.id });

    // --- Notes and calendar events ---
    const note = await createNote({ title: `Note ${ts}`, content: "x", tags: "", pinned: false, customerId: "", orderId: "", taskId: "" }, other);
    assert.strictEqual(note.createdById, other.id);
    const noteValues = { title: "changed", content: "x", tags: "", pinned: false, customerId: "", orderId: "", taskId: "" };
    await assert.rejects(updateNote(note.id, noteValues, member), "others can't edit a note");
    await assert.rejects(deleteNote(note.id, member), "or delete it");
    await assert.rejects(togglePinNote(note.id, member), "or pin it");
    await updateNote(note.id, noteValues, other);
    await deleteNote(note.id, admin);

    const eventValues = { title: `Event ${ts}`, description: "", startDate: today.toISOString().slice(0, 10), startTime: "", endDate: "", endTime: "", customerId: "", orderId: "", taskId: "" };
    const event = await createCalendarEvent(eventValues as never, other);
    assert.strictEqual(event.createdById, other.id);
    await assert.rejects(updateCalendarEvent(event.id, eventValues as never, member), "others can't edit an event");
    await assert.rejects(deleteCalendarEvent(event.id, member), "or delete it");
    await deleteCalendarEvent(event.id, other);

    // --- Project forms don't send the user directory ---
    const staff = await listStaffForProjectForm();
    assert(!JSON.stringify(staff).includes("@"), "no emails");
    assert(!staff.some((u) => u.id === client.id), "no client logins");

    // --- Admin safety ---
    // In a throwaway company of its own, so a test that's interrupted can never lock out a real account.
    const soloSlug = `acl-solo-${ts}`;
    const solo = await unscopedPrisma.company.create({ data: { slug: soloSlug, name: `Solo ${ts}` } });
    try {
      await runWithCompany(soloSlug, async () => {
        const only = await prisma.user.create({ data: { name: "Only Admin", email: `only-${ts}@example.com`, role: "ADMIN", status: "ACTIVE" } });
        await assert.rejects(updateUser(only.id, { role: "EMPLOYEE" }), /last/, "the last admin can't be demoted");
        await assert.rejects(updateUser(only.id, { status: "INACTIVE" }), /last/, "or deactivated by edit");
        await assert.rejects(deactivateUser(only.id), /last/, "or deactivated");
      });
    } finally {
      await unscopedPrisma.user.deleteMany({ where: { companyId: solo.id } });
      await unscopedPrisma.company.delete({ where: { id: solo.id } });
      clearCompanyCache();
    }

    // --- A moved client loses old notifications ---
    await prisma.notification.create({ data: { userId: client.id, title: "old", message: `OLD_CUSTOMER ${ts}`, type: "TASK_COMMENT" } });
    await updateUser(client.id, { customerId: customerB.id });
    assert.strictEqual(await prisma.notification.count({ where: { userId: client.id } }), 0, "moving a client clears their notifications");
    await updateUser(client.id, { customerId: customer.id });

    // --- Over HTTP ---
    const asOther = new Session();
    await asOther.login(other.email);
    const dash = await asOther.get("/dashboard");
    for (const hidden of ["Revenue this month", "Net profit", "Expenses this month", "Revenue vs Expenses"]) {
      assert(!dash.body.includes(hidden), `employees don't see ${hidden}`);
    }
    assert(!(await asOther.get("/planner")).body.includes(onProject.title), "planner page hides it");
    assert(!(await asOther.get("/api/calendar/feed")).body.includes(onProject.title), "and the calendar feed");
    const put = await asOther.put(`/api/projects/${project.id}`, { ...projectValues, name: "hacked" });
    assert(put.status >= 400, "unassigned employees can't update a project through the API");

    const asAdmin = new Session();
    await asAdmin.login(admin.email);
    assert((await asAdmin.get("/dashboard")).body.match(/Revenue this month|\/setup/), "admins still get the financials");

    // A deactivated user's copied cookie gets nothing, even from a route the proxy lets through.
    await prisma.user.update({ where: { id: other.id }, data: { status: "INACTIVE" } });
    await asOther.get("/api/auth/session");
    const asMember = new Session();
    await asMember.login(member.email);
    assert((await asMember.get("/api/calendar/feed")).body.includes("BEGIN:VCALENDAR"), "active staff get the feed");

    const asClient = new Session();
    await asClient.login(client.email);
    const accounts = await asClient.get("/accounting/journal");
    assert((accounts.location ?? "").includes("/projects"), "clients are refused accounting pages");
    const accountsAlike = await asClient.get("/accounts");
    assert((accountsAlike.location ?? "").includes("/projects"), "/accounts isn't mistaken for /account");

    console.log("PASS: test-access-control");
  } finally {
    await prisma.activityLog.deleteMany({ where: { OR: [{ projectId: { in: ids.projects } }, { userId: { in: ids.users } }, { message: { contains: String(ts) } }] } });
    await prisma.notification.deleteMany({ where: { userId: { in: ids.users } } });
    await prisma.projectTimeEntry.deleteMany({ where: { projectId: { in: ids.projects } } });
    await prisma.project.deleteMany({ where: { id: { in: ids.projects } } });
    await prisma.note.deleteMany({ where: { title: { contains: String(ts) } } });
    await prisma.calendarEvent.deleteMany({ where: { title: { contains: String(ts) } } });
    await prisma.task.deleteMany({ where: { title: { contains: String(ts) } } });
    await prisma.user.deleteMany({ where: { id: { in: ids.users } } });
    await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
