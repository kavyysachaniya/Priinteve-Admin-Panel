// scripts/test-client-access.ts
// Signs in over HTTP and checks what each role actually receives, including the page payload
// that Client Components get. Needs a running server on the same database as this script.
// Bodies are checked, not just status codes: routes with loading.tsx can stream a 200
// even for redirect() and notFound().
import assert from "node:assert";
import { prisma } from "../lib/prisma";
import { hashPassword } from "../lib/auth/password";
import * as taskService from "../lib/services/tasks";
import { addTaskComment } from "../lib/services/task-comments";
import { getTaskAttachmentDownloadUrl } from "../lib/services/attachments";
import type { SessionUser } from "../lib/auth/session";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
if (process.env.ALLOW_TEST_WRITES !== "yes") {
  console.error("Refusing to run: this writes to the database in .env. Use a Neon branch, then set ALLOW_TEST_WRITES=yes.");
  process.exit(1);
}

const ts = Date.now();
const PASSWORD = `Test-${ts}-password`;
const S = {
  notes: `HIDDEN_NOTES_${ts}`,
  otherCustomer: `HIDDEN_OTHER_CUSTOMER_${ts}`,
  otherPhone: `8${String(ts).slice(-9)}`,
  staffEmail: `hidden-staff-${ts}@example.com`,
  workerName: `HIDDEN_WORKER_${ts}`,
  workDescription: `HIDDEN_WORK_${ts}`,
  activity: `HIDDEN_ACTIVITY_${ts}`,
  mentioned: `HIDDEN_MENTIONED_${ts}`,
  otherNotes: `HIDDEN_OTHER_NOTES_${ts}`,
  unsharedTask: `HIDDEN_UNSHARED_TASK_${ts}`,
  unsharedWork: `HIDDEN_UNSHARED_WORK_${ts}`,
  internalComment: `HIDDEN_INTERNAL_COMMENT_${ts}`,
  internalFile: `HIDDEN_INTERNAL_FILE_${ts}.pdf`,
};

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
  async login(email: string, password: string) {
    const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
    this.store(csrfRes);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
    const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: this.header() },
      body: new URLSearchParams({ csrfToken, email, password, json: "true" }),
    });
    this.store(res);
    const session = await this.get("/api/auth/session");
    return session.body.includes(email);
  }
  async send(method: string, path: string, body?: unknown) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      redirect: "manual",
      headers: { "content-type": "application/json", cookie: this.header() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.text() };
  }
  async get(path: string) {
    const res = await fetch(`${BASE}${path}`, { redirect: "manual", headers: { cookie: this.header() } });
    this.store(res);
    return { status: res.status, body: await res.text() };
  }
}

function assertNoSecrets(path: string, body: string) {
  for (const [name, value] of Object.entries(S)) {
    assert(!body.includes(value), `${path} leaked ${name}`);
  }
}

async function run() {
  const hash = await hashPassword(PASSWORD);
  const ids = { users: [] as string[], customers: [] as string[], projects: [] as string[] };

  try {
    const customerA = await prisma.customer.create({ data: { type: "BUSINESS", name: `Client A ${ts}`, phone: `7${String(ts).slice(-9)}`, status: "ACTIVE" } });
    const customerB = await prisma.customer.create({ data: { type: "BUSINESS", name: S.otherCustomer, phone: S.otherPhone, status: "ACTIVE" } });
    ids.customers.push(customerA.id, customerB.id);

    const mkUser = async (name: string, email: string, role: "ADMIN" | "EMPLOYEE" | "CLIENT", customerId?: string) => {
      const u = await prisma.user.create({ data: { name, email, role, status: "ACTIVE", passwordHash: hash, customerId } });
      ids.users.push(u.id);
      return u;
    };
    const staff = await mkUser(`Assignee ${ts}`, S.staffEmail, "EMPLOYEE");
    const worker = await mkUser(S.workerName, `worker-${ts}@example.com`, "EMPLOYEE");
    const mentioned = await mkUser(S.mentioned, `mentioned-${ts}@example.com`, "ADMIN"); // taggable on any project, not a team member
    const client = await mkUser(`Client ${ts}`, `client-${ts}@example.com`, "CLIENT", customerA.id);
    const unlinked = await mkUser(`Unlinked ${ts}`, `unlinked-${ts}@example.com`, "CLIENT");

    const projectA = await prisma.project.create({ data: { name: `Project A ${ts}`, customerId: customerA.id, assignedToId: staff.id, notes: S.notes } });
    const projectB = await prisma.project.create({ data: { name: `Project B ${ts}`, customerId: customerB.id, notes: S.otherNotes } });
    ids.projects.push(projectA.id, projectB.id);
    await prisma.projectAssignment.create({ data: { projectId: projectA.id, employeeId: staff.id, assignedById: staff.id } });

    const taskA = await prisma.task.create({ data: { title: `Task A ${ts}`, projectId: projectA.id, assignedToId: staff.id, customerId: customerA.id, clientVisible: true, createdById: staff.id, createdByRole: "EMPLOYEE" } });
    const taskUnassigned = await prisma.task.create({ data: { title: `Task no assignee ${ts}`, projectId: projectA.id, clientVisible: true, createdById: staff.id, createdByRole: "EMPLOYEE" } });
    const taskHidden = await prisma.task.create({ data: { title: S.unsharedTask, projectId: projectA.id, assignedToId: staff.id, createdById: staff.id, createdByRole: "EMPLOYEE" } });
    await prisma.projectTimeEntry.create({ data: { projectId: projectA.id, taskId: taskHidden.id, userId: staff.id, taskDescription: S.unsharedWork, startedAt: new Date(ts - 3600000), endedAt: new Date(ts), durationSeconds: 3600, status: "COMPLETED", approvedAt: new Date() } });
    await prisma.taskComment.create({ data: { taskId: taskA.id, authorId: staff.id, body: S.internalComment } });
    await prisma.taskComment.create({ data: { taskId: taskA.id, authorId: staff.id, body: `Shared comment ${ts}`, internal: false } });
    const mkFile = (fileName: string, internal: boolean) => prisma.attachment.create({ data: { fileName, fileUrl: "s3://test/x", entityType: "task", entityId: taskA.id, storageKey: `test/${fileName}`, uploadedById: staff.id, internal } });
    const internalFile = await mkFile(S.internalFile, true);
    await mkFile(`shared-${ts}.pdf`, false);
    await prisma.taskMention.create({ data: { taskId: taskA.id, employeeId: mentioned.id, taggedById: staff.id } });
    await prisma.activityLog.create({ data: { type: "test", message: S.activity, entityType: "task", entityId: taskA.id, taskId: taskA.id, projectId: projectA.id } });
    await prisma.projectTimeEntry.create({ data: { projectId: projectA.id, taskId: taskA.id, userId: worker.id, taskDescription: S.workDescription, startedAt: new Date(), status: "RUNNING" } });

    // --- Client: only safe data everywhere ---
    const c = new Session();
    assert(await c.login(client.email, PASSWORD), "client can sign in");
    for (const [path, mustInclude] of [
      ["/projects", projectA.name],
      [`/projects/${projectA.id}`, projectA.name],
      ["/tasks", taskA.title],
      ["/tasks/weekly", ""],
      [`/tasks/${taskA.id}`, `Shared comment ${ts}`],
      [`/tasks/${taskHidden.id}`, ""],
      [`/api/projects/${projectA.id}/time-entries`, ""],
      [`/api/projects/${projectA.id}`, projectA.name],
      [`/api/projects/${projectA.id}/assignments`, ""],
      [`/api/projects/${projectA.id}/tasks`, taskA.title],
      [`/api/tasks/${taskA.id}`, taskA.title],
      [`/projects/${projectA.id}/edit`, ""],
      ["/projects/new", ""],
      [`/projects/${projectB.id}`, ""],
    ] as const) {
      const { body } = await c.get(path);
      assertNoSecrets(path, body);
      if (mustInclude) assert(body.includes(mustInclude), `${path} should show ${mustInclude}`);
    }
    for (const path of ["/projects/new", `/projects/${projectA.id}/edit`]) {
      const { status, body } = await c.get(path);
      assert(status >= 300 || !body.includes("Create New Project") && !body.includes("Edit: "), `${path} must not show the form to clients`);
    }
    assert.strictEqual((await c.get(`/api/projects/${projectB.id}`)).status, 404, "other customer's project is 404");
    assert(!(await c.get(`/projects/${projectB.id}`)).body.includes(projectB.name), "other customer's project page and title are hidden");

    // --- Review focus: client with no linked customer sees the empty portal ---
    const u = new Session();
    assert(await u.login(unlinked.email, PASSWORD), "unlinked client can sign in");
    assert((await u.get("/projects")).body.includes("Welcome to Your Project Portal"), "unlinked client sees the empty portal");

    // --- Sharing: unshared tasks and internal items don't exist for clients ---
    const clientUser: SessionUser = { id: client.id, name: client.name, email: client.email, role: "CLIENT", customerId: customerA.id };
    const staffUser: SessionUser = { id: staff.id, name: staff.name, email: staff.email, role: "EMPLOYEE" };
    assert((await c.get(`/tasks/${taskA.id}`)).body.includes(`shared-${ts}.pdf`), "client sees shared files");
    assert.strictEqual((await c.get(`/api/tasks/${taskHidden.id}`)).status, 404, "unshared task is 404");
    assert.strictEqual(await taskService.getTaskDetail(taskHidden.id, clientUser), null);
    await assert.rejects(getTaskAttachmentDownloadUrl(clientUser, internalFile.id), "client can't download an internal file");
    await assert.rejects(addTaskComment(clientUser, { taskId: taskHidden.id, body: "x" }), "client can't comment on an unshared task");

    // --- Client writes are refused on the server ---
    assert.strictEqual((await c.send("PATCH", `/api/tasks/${taskA.id}`, { title: "x" })).status, 403, "PATCH refused");
    assert.strictEqual((await c.send("DELETE", `/api/tasks/${taskA.id}`)).status, 403, "DELETE refused");
    assert.strictEqual((await c.send("POST", `/api/projects/${projectA.id}/tasks`, { title: "x" })).status, 403, "POST refused");
    const values = taskService.taskToFormValues(taskA);
    await assert.rejects(taskService.createTask({ ...values, title: "x" }, clientUser), "service refuses create");
    await assert.rejects(taskService.updateTask(taskA.id, { ...values, title: "x" }, clientUser), "service refuses update");
    await assert.rejects(taskService.moveTask(taskA.id, { status: "COMPLETED" }, clientUser), "service refuses move");
    await assert.rejects(taskService.toggleTaskStatus(taskA.id, clientUser), "service refuses toggle");
    await assert.rejects(taskService.deleteTask(taskA.id, clientUser), "service refuses delete");

    // --- Client comments reach the team and are visible; staff comments default to internal ---
    const clientCommentId = await addTaskComment(clientUser, { taskId: taskUnassigned.id, body: `Client says ${ts}` });
    const clientComment = await prisma.taskComment.findUniqueOrThrow({ where: { id: clientCommentId } });
    assert.strictEqual(clientComment.internal, false, "client comments are never internal");
    assert.strictEqual(await prisma.notification.count({ where: { userId: staff.id, message: { contains: `Client says ${ts}` } } }), 1, "project team hears about a client comment on an unassigned task");
    const staffCommentId = await addTaskComment(staffUser, { taskId: taskUnassigned.id, body: `Staff private ${ts}` });
    assert.strictEqual((await prisma.taskComment.findUniqueOrThrow({ where: { id: staffCommentId } })).internal, true, "staff comments default to internal");
    assert.strictEqual(await prisma.notification.count({ where: { userId: client.id, message: { contains: `Staff private ${ts}` } } }), 0, "client isn't notified of internal comments");
    await addTaskComment(staffUser, { taskId: taskUnassigned.id, body: `Staff shared ${ts}`, internal: false });
    assert.strictEqual(await prisma.notification.count({ where: { userId: client.id, message: { contains: `Staff shared ${ts}` } } }), 1, "client who commented hears about shared replies");

    // --- Assigning a client to an unshared task doesn't reveal its title ---
    await taskService.createTask({ ...values, title: `Quiet ${ts}`, assigneeId: client.id, assignedToId: client.id, clientVisible: false, mentionUserIds: [] }, staffUser);
    assert.strictEqual(await prisma.notification.count({ where: { userId: client.id, message: { contains: `Quiet ${ts}` } } }), 0, "no notification reveals an unshared task");

    // --- Employees: edit page is scoped to assigned projects ---
    const e = new Session();
    assert(await e.login(staff.email, PASSWORD), "employee can sign in");
    assert((await e.get(`/projects/${projectA.id}/edit`)).body.includes(S.notes), "assigned employee can edit, with notes");
    assert(!(await e.get(`/projects/${projectB.id}/edit`)).body.includes(S.otherNotes), "unassigned employee can't open the edit page");

    // --- Review focus: an inactive customer's clients can't sign in ---
    await prisma.customer.update({ where: { id: customerA.id }, data: { status: "INACTIVE" } });
    assert(!(await new Session().login(client.email, PASSWORD)), "inactive customer's client can't sign in");

    console.log("PASS: test-client-access");
  } finally {
    await prisma.attachment.deleteMany({ where: { fileName: { contains: String(ts) } } });
    await prisma.activityLog.deleteMany({ where: { OR: [{ projectId: { in: ids.projects } }, { userId: { in: ids.users } }] } });
    await prisma.projectTimeEntry.deleteMany({ where: { projectId: { in: ids.projects } } });
    await prisma.project.deleteMany({ where: { id: { in: ids.projects } } }); // cascades to tasks
    await prisma.notification.deleteMany({ where: { userId: { in: ids.users } } });
    await prisma.user.deleteMany({ where: { id: { in: ids.users } } });
    await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
