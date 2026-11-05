# Phase 1: Close Client Data Leaks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure a `CLIENT` login can receive only safe data from every page and API route, before any outside client logs in.

**Architecture:** One pure module, `lib/auth/client-redaction.ts`, builds whitelisted copies of project and task data. Services apply it for `CLIENT` users, so unsafe fields never reach Client Components or JSON responses. Page gates, login checks and account rules close the remaining gaps. No schema change.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Prisma 6, Auth.js v5, Zod 4. Tests are `npx tsx` scripts using `node:assert` (the repo has no test framework).

**Spec:** `docs/superpowers/specs/2026-11-05-saas-client-portal-design.md` (Phase 1)

## Global Constraints

- No new dependencies. No schema change, so no `db:push`.
- Don't change staff behaviour, except that employees lose edit-page access to projects they aren't assigned to.
- Don't query Prisma in new page code. The Prisma calls already in the two project form pages stay.
- Every `app/(app)` page keeps `export const dynamic = "force-dynamic"`.
- Clients can see assignee names, but not emails. Clients still see approved time.
- Task visibility, comment and file sharing, and removing client create/edit/delete are **Phase 2**, not here.
- Tests that write data run against a **Neon branch**, never the production database.
- Commits use `git commit` normally, never `--no-verify`, and end with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- Base branch: **`feat/desktop-time-tracker` at `00d260a`, or `main` once that commit is merged.** This plan depends on `activeTimers` from that commit. The spec said `main`, which didn't have it at the last successful fetch.

## Review Focus

1. A client whose user record has no linked customer (older accounts) should see the empty portal, not an error. Pinned in Task 1.
2. A client saving their own task must not wipe the staff-set links hidden from them. Pinned in Task 1, fixed in Task 4.
3. Marking a customer inactive must stop that customer's client logins. Pinned in Task 1, fixed in Task 7.
4. A crafted `callbackUrl` (`//evil.com`, `/\evil.com`, `https://evil.com`, embedded tab) must fall back to the dashboard. Pinned in Task 6.
5. Pages with a `loading.tsx` can return HTTP 200 while streaming, even for `redirect()` or `notFound()`, so tests must check the **response body**, not only the status. Applied throughout Task 1.

---

### Task 1: End-to-end leak test (fails first)

**Files:**
- Create: `scripts/test-client-access.ts`

**Interfaces:**
- Produces: `npx tsx scripts/test-client-access.ts`, which needs a running server on the same database. Later tasks re-run it. Phase 2 extends it.

- [ ] **Step 1: Point local `.env` at a Neon branch and start the server**

Confirm `DATABASE_URL` and `DIRECT_URL` are a throwaway Neon branch. If unsure, stop and ask. Then run `npm run dev` in a separate terminal.

- [ ] **Step 2: Write the test**

```ts
// scripts/test-client-access.ts
// Signs in over HTTP and checks what each role actually receives, including the page payload
// that Client Components get. Needs a running server on the same database as this script.
// Bodies are checked, not just status codes: routes with loading.tsx can stream a 200
// even for redirect() and notFound().
import assert from "node:assert";
import { prisma } from "../lib/prisma";
import { hashPassword } from "../lib/auth/password";
import * as taskService from "../lib/services/tasks";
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
    const mentioned = await mkUser(S.mentioned, `mentioned-${ts}@example.com`, "EMPLOYEE");
    const client = await mkUser(`Client ${ts}`, `client-${ts}@example.com`, "CLIENT", customerA.id);
    const unlinked = await mkUser(`Unlinked ${ts}`, `unlinked-${ts}@example.com`, "CLIENT");

    const projectA = await prisma.project.create({ data: { name: `Project A ${ts}`, customerId: customerA.id, assignedToId: staff.id, notes: S.notes } });
    const projectB = await prisma.project.create({ data: { name: `Project B ${ts}`, customerId: customerB.id, notes: S.otherNotes } });
    ids.projects.push(projectA.id, projectB.id);
    await prisma.projectAssignment.create({ data: { projectId: projectA.id, employeeId: staff.id, assignedById: staff.id } });

    const taskA = await prisma.task.create({ data: { title: `Task A ${ts}`, projectId: projectA.id, assignedToId: staff.id, customerId: customerA.id, createdById: client.id, createdByRole: "CLIENT" } });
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
      [`/tasks/${taskA.id}`, taskA.title],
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

    // --- Review focus: saving as a client keeps a link hidden from the client ---
    const clientUser: SessionUser = { id: client.id, name: client.name, email: client.email, role: "CLIENT", customerId: customerA.id };
    const raw = await taskService.getTaskDetail(taskA.id, clientUser);
    assert(raw, "client can load own task");
    const { redactTaskDetailForClient } = await import("../lib/auth/client-redaction");
    const values = taskService.taskToFormValues(redactTaskDetailForClient(raw));
    await taskService.updateTask(taskA.id, { ...values, title: `Task A edited ${ts}` }, clientUser);
    const after = await prisma.task.findUniqueOrThrow({ where: { id: taskA.id } });
    assert.strictEqual(after.customerId, customerA.id, "client save keeps the staff-set customer link");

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
    await prisma.activityLog.deleteMany({ where: { projectId: { in: ids.projects } } });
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
```

- [ ] **Step 3: Run it and record the first failure**

Run (Git Bash): `ALLOW_TEST_WRITES=yes npx tsx scripts/test-client-access.ts`
Expected: FAIL, either on a missing `client-redaction` module or with `/projects leaked notes`. A leak message confirms the leak is real, not just inferred from reading code. If nothing leaks, stop and report it.

- [ ] **Step 4: Commit**

```bash
git add scripts/test-client-access.ts
git commit -m "test(client): add end-to-end client data leak test"
```

---

### Task 2: Redaction module

**Files:**
- Create: `lib/auth/client-redaction.ts`
- Create: `scripts/test-client-redaction.ts`

**Interfaces:**
- Consumes: types `ActiveTimerInfo`, `ProjectDetail`, `ProjectListItem` (`lib/services/projects.ts`); `BoardTask`, `TaskDetail`, `TaskListItem` (`lib/services/tasks.ts`). Type-only imports, so no runtime cycle.
- Produces: `redactActiveTimerForClient(t)`, `redactProjectListItemForClient(p)`, `redactProjectDetailForClient(p)`, `redactBoardTaskForClient(t)`, `redactTaskListItemForClient(t)`, `redactTaskDetailForClient(t)`. Each returns the same type it receives.

- [ ] **Step 1: Write the failing test** (no database needed)

```ts
// scripts/test-client-redaction.ts
import assert from "node:assert";
import {
  redactActiveTimerForClient,
  redactBoardTaskForClient,
  redactProjectDetailForClient,
  redactTaskDetailForClient,
  redactTaskListItemForClient,
} from "../lib/auth/client-redaction";

const SECRET = "SECRET_VALUE";
const secretUser = { id: "u1", name: "Assignee", email: SECRET };
const now = new Date();

const baseTask = {
  id: "t1", title: "Task", description: "d", status: "TODO", priority: "HIGH", dueDate: null, dueTime: null,
  position: 1, estimatedMinutes: null, completedAt: null, tags: null, createdAt: now, updatedAt: now,
  projectId: "p1", assignedToId: "u1", createdById: "c1", createdByRole: "CLIENT",
  customerId: SECRET, orderId: SECRET, quotationId: SECRET, invoiceId: SECRET, productionJobId: SECRET, reminder: now,
  futureInternalColumn: SECRET,
};

const project = {
  id: "p1", name: "P", code: "C", description: "d", status: "IN_PROGRESS", priority: "LOW", customerId: "cust",
  assignedToId: "u1", startDate: null, dueDate: null, notes: SECRET, createdById: SECRET, createdAt: now, updatedAt: now,
  futureInternalColumn: SECRET,
  customer: { id: "cust", name: "N", email: SECRET, phone: SECRET },
  assignedTo: secretUser,
  createdBy: { id: "s", name: SECRET },
  assignments: [{ id: "a", employeeId: "u1", assignedById: SECRET, assignedBy: { id: "s", name: SECRET }, employee: secretUser }],
  tasks: [{ ...baseTask, assignedTo: secretUser, createdBy: { id: "s", name: "n" }, mentions: [{ employee: { id: "e", name: SECRET } }] }],
  timeEntries: [
    { id: "r", projectId: "p1", status: "RUNNING", startedAt: now, endedAt: null, durationSeconds: 0, approvedAt: null, userId: SECRET, taskId: SECRET, taskDescription: SECRET, notes: SECRET, flaggedForReview: SECRET, user: { id: SECRET, name: SECRET, email: SECRET }, task: { id: SECRET, title: SECRET } },
    { id: "d", projectId: "p1", status: "STOPPED", startedAt: now, endedAt: now, durationSeconds: 60, approvedAt: now, userId: "u1", taskId: "t1", taskDescription: "Shared work", notes: SECRET, flaggedForReview: SECRET, user: { id: "u1", name: "Assignee", email: SECRET }, task: { id: "t1", title: "Task" } },
  ],
  activityLogs: [{ id: "l", message: SECRET }],
  totalDurationSeconds: 60,
  timerStatus: "RUNNING",
  myTimerStatus: "IDLE",
  activeTimer: { id: "r", startedAt: now, elapsedSeconds: 5, userId: SECRET, userName: SECRET, taskDescription: SECRET, taskId: SECRET },
  activeTimers: [{ id: "r", startedAt: now, elapsedSeconds: 5, userId: SECRET, userName: SECRET, taskDescription: SECRET, taskId: SECRET }],
};

const anyArg = <T>(v: unknown) => v as T;

const redactedProject = redactProjectDetailForClient(anyArg(project));
assert(!JSON.stringify(redactedProject).includes(SECRET), "project detail has no secrets");
assert.strictEqual(redactedProject.name, "P");
assert.strictEqual(redactedProject.totalDurationSeconds, 60);
assert.strictEqual(redactedProject.assignments[0].employee.name, "Assignee", "team names stay");
assert.strictEqual(redactedProject.timeEntries[1].taskDescription, "Shared work", "approved work stays");
assert.deepStrictEqual(redactedProject.activityLogs, []);
assert.strictEqual(redactedProject.activeTimers.length, 1, "someone is working stays");

const timer = redactActiveTimerForClient(anyArg(project.activeTimer));
assert.strictEqual(timer.userName, null);
assert.strictEqual(timer.taskDescription, null);

const board = redactBoardTaskForClient(anyArg({
  ...baseTask,
  assignedTo: { id: "u1", name: "Assignee", role: "EMPLOYEE" },
  createdBy: { id: "c1", name: "Client" },
  project: { id: "p1", name: "P", customerId: "cust" },
  mentions: [{ employee: { id: "e", name: SECRET } }],
  timeEntries: [{ id: "r", userId: SECRET, startedAt: now, user: { name: SECRET } }],
}));
assert(!JSON.stringify(board).includes(SECRET), "board task has no secrets");
assert.strictEqual(board.createdById, "c1", "ownership check still works");
assert.strictEqual(board.timeEntries.length, 1, "running indicator stays");

const list = redactTaskListItemForClient(anyArg({
  ...baseTask,
  assignedTo: secretUser,
  createdBy: { id: "c1", name: "Client" },
  customer: { id: SECRET, name: SECRET },
  order: { id: SECRET, number: SECRET },
  project: { id: "p1", name: "P", customerId: "cust" },
  mentions: [{ employee: { id: "e", name: SECRET } }],
}));
assert(!JSON.stringify(list).includes(SECRET), "task list item has no secrets");
assert.strictEqual(list.assignedTo?.name, "Assignee");

const detail = redactTaskDetailForClient(anyArg({
  ...baseTask,
  assignedTo: secretUser,
  createdBy: { id: "c1", name: "Client" },
  customer: { id: SECRET, name: SECRET },
  order: { id: SECRET, number: SECRET },
  quotation: { id: SECRET, number: SECRET },
  invoice: { id: SECRET, number: SECRET },
  productionJob: { id: SECRET, number: SECRET, itemName: SECRET },
  project: { id: "p1", name: "P", customerId: "cust", assignedToId: SECRET, assignments: [{ employeeId: SECRET }] },
  mentions: [{ employee: { id: "e", name: SECRET } }],
  activityLogs: [{ id: "l", message: SECRET }],
}));
assert(!JSON.stringify(detail).includes(SECRET), "task detail has no secrets");
assert.deepStrictEqual(detail.activityLogs, []);
assert.strictEqual(detail.project?.customerId, "cust");

console.log("PASS: test-client-redaction");
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx tsx scripts/test-client-redaction.ts`
Expected: FAIL with `Cannot find module` for `client-redaction`.

- [ ] **Step 3: Write the module**

```ts
// lib/auth/client-redaction.ts
import type { ActiveTimerInfo, ProjectDetail, ProjectListItem } from "@/lib/services/projects";
import type { BoardTask, TaskDetail, TaskListItem } from "@/lib/services/tasks";

/**
 * Safe copies of project and task data for CLIENT users. These whitelist fields, so a column added
 * later stays hidden until someone adds it here. They keep the staff types so shared components
 * still work; fields clients must not see are empty, and components must not rely on them for clients.
 */

type Person = { id: string; name: string };
const nameOnly = (p: Person | null | undefined) => (p ? { id: p.id, name: p.name, email: "" } : null);

export function redactActiveTimerForClient(t: ActiveTimerInfo): ActiveTimerInfo {
  return { id: t.id, startedAt: t.startedAt, elapsedSeconds: t.elapsedSeconds, userId: null, userName: null, taskDescription: null, taskId: null };
}

type EntryInput = {
  id: string;
  projectId: string;
  status: string;
  startedAt: Date;
  endedAt: Date | null;
  durationSeconds: number;
  approvedAt: Date | null;
  userId: string | null;
  taskId?: string | null;
  taskDescription?: string | null;
  user?: Person | null;
  task?: { id: string; title: string } | null;
};

/** A running entry shows only that work is happening. Approved entries were shared with the client deliberately. */
function redactTimeEntry(e: EntryInput) {
  const base = {
    id: e.id,
    projectId: e.projectId,
    status: e.status,
    startedAt: e.startedAt,
    endedAt: e.endedAt,
    durationSeconds: e.durationSeconds,
    approvedAt: e.approvedAt,
    notes: null,
  };
  if (e.status === "RUNNING") return { ...base, userId: null, taskId: null, taskDescription: null, user: null, task: null };
  return {
    ...base,
    userId: e.userId,
    taskId: e.taskId ?? null,
    taskDescription: e.taskDescription ?? null,
    user: nameOnly(e.user),
    task: e.task ? { id: e.task.id, title: e.task.title } : null,
  };
}

function redactProjectBase(p: ProjectListItem | ProjectDetail) {
  return {
    id: p.id,
    name: p.name,
    code: p.code,
    description: p.description,
    status: p.status,
    priority: p.priority,
    customerId: p.customerId,
    assignedToId: null,
    startDate: p.startDate,
    dueDate: p.dueDate,
    notes: null,
    createdById: null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    customer: null,
    assignedTo: nameOnly(p.assignedTo),
    createdBy: null,
    assignments: p.assignments.map((a) => ({ employeeId: a.employeeId, employee: nameOnly(a.employee) })),
    tasks: p.tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority })),
    timeEntries: (p.timeEntries as unknown as EntryInput[]).map(redactTimeEntry),
    totalDurationSeconds: p.totalDurationSeconds,
    timerStatus: p.timerStatus,
    myTimerStatus: p.myTimerStatus,
    activeTimer: p.activeTimer ? redactActiveTimerForClient(p.activeTimer) : null,
    activeTimers: p.activeTimers.map(redactActiveTimerForClient),
  };
}

export function redactProjectListItemForClient(p: ProjectListItem): ProjectListItem {
  return redactProjectBase(p) as unknown as ProjectListItem;
}

export function redactProjectDetailForClient(p: ProjectDetail): ProjectDetail {
  return { ...redactProjectBase(p), activityLogs: [] } as unknown as ProjectDetail;
}

type TaskScalars = Pick<
  BoardTask,
  | "id" | "title" | "description" | "status" | "priority" | "dueDate" | "dueTime" | "position"
  | "estimatedMinutes" | "completedAt" | "tags" | "createdAt" | "updatedAt" | "projectId"
  | "assignedToId" | "createdById" | "createdByRole"
>;

function redactTaskScalars(t: TaskScalars) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    dueDate: t.dueDate,
    dueTime: t.dueTime,
    position: t.position,
    estimatedMinutes: t.estimatedMinutes,
    completedAt: t.completedAt,
    tags: t.tags,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    projectId: t.projectId,
    assignedToId: t.assignedToId,
    createdById: t.createdById,
    createdByRole: t.createdByRole,
    customerId: null,
    orderId: null,
    quotationId: null,
    invoiceId: null,
    productionJobId: null,
    reminder: null,
  };
}

export function redactBoardTaskForClient(t: BoardTask): BoardTask {
  return {
    ...redactTaskScalars(t),
    assignedTo: t.assignedTo ? { id: t.assignedTo.id, name: t.assignedTo.name, role: t.assignedTo.role } : null,
    createdBy: t.createdBy ? { id: t.createdBy.id, name: t.createdBy.name } : null,
    project: t.project ? { id: t.project.id, name: t.project.name, customerId: t.project.customerId } : null,
    mentions: [],
    timeEntries: t.timeEntries.map((e) => ({ id: e.id, userId: null, startedAt: e.startedAt, user: null })),
  } as unknown as BoardTask;
}

export function redactTaskListItemForClient(t: TaskListItem): TaskListItem {
  return {
    ...redactTaskScalars(t),
    assignedTo: nameOnly(t.assignedTo),
    createdBy: t.createdBy ? { id: t.createdBy.id, name: t.createdBy.name } : null,
    customer: null,
    order: null,
    project: t.project ? { id: t.project.id, name: t.project.name, customerId: t.project.customerId } : null,
    mentions: [],
  } as unknown as TaskListItem;
}

/** For display and JSON only. Services use the unredacted task for their own access checks. */
export function redactTaskDetailForClient(t: TaskDetail): TaskDetail {
  return {
    ...redactTaskScalars(t),
    assignedTo: nameOnly(t.assignedTo),
    createdBy: t.createdBy ? { id: t.createdBy.id, name: t.createdBy.name } : null,
    customer: null,
    order: null,
    quotation: null,
    invoice: null,
    productionJob: null,
    project: t.project
      ? { id: t.project.id, name: t.project.name, customerId: t.project.customerId, assignedToId: null, assignments: [] }
      : null,
    mentions: [],
    activityLogs: [],
  } as unknown as TaskDetail;
}
```

- [ ] **Step 4: Run tests and type check**

Run: `npx tsx scripts/test-client-redaction.ts` — Expected: `PASS: test-client-redaction`
Run: `npx tsc --noEmit` — Expected: no errors. If a scalar in `TaskScalars` doesn't exist on the model, the compiler names it; correct the name against `prisma/schema.prisma`.

- [ ] **Step 5: Commit**

```bash
git add lib/auth/client-redaction.ts scripts/test-client-redaction.ts
git commit -m "feat(auth): add whitelisted client redaction for projects and tasks"
```

---

### Task 3: Apply redaction to projects and gate the form pages

**Files:**
- Modify: `lib/services/projects.ts:205-214, 334, 372, 434, 1794`
- Modify: `lib/auth/projects.ts:161-172`
- Modify: `app/api/projects/[id]/assignments/route.ts:22-23`
- Modify: `app/(app)/projects/new/page.tsx`
- Modify: `app/(app)/projects/[id]/edit/page.tsx`
- Modify: `app/(app)/projects/[id]/page.tsx:10-19`

**Interfaces:**
- Consumes: `redactProjectListItemForClient`, `redactProjectDetailForClient`, `redactActiveTimerForClient` from Task 2.

Existing fallbacks in `client-project-dashboard.tsx:165` and `project-timer-tab.tsx:404-406` already print "Team member" and "Working on project" when the name is null, so **no component change is needed**.

- [ ] **Step 1: Redact in the service**

In `lib/services/projects.ts`, add the import and a helper below `withClientAwareMetrics`:

```ts
import { redactProjectDetailForClient, redactProjectListItemForClient } from "@/lib/auth/client-redaction";

function listItemForViewer<T>(project: T, user?: SessionUser): T {
  if (user?.role !== "CLIENT") return project;
  return redactProjectListItemForClient(project as unknown as ProjectListItem) as unknown as T;
}
```

Change both list sites (lines 334 and 372):

```ts
const projects = orderedRaw.map((p) => listItemForViewer(withClientAwareMetrics(p, user), user));
```
```ts
const projects = projectsRaw.map((p) => listItemForViewer(withClientAwareMetrics(p, user), user));
```

Change the end of `getProjectById` (line 434):

```ts
const result = withClientAwareMetrics(project, user);
return user?.role === "CLIENT" ? redactProjectDetailForClient(result) : result;
```

In `listProjectTimeEntries` (line 1794), drop notes from the client shape:

```ts
taskDescription: e.taskDescription || (e.task?.title ?? "General work"),
```

- [ ] **Step 2: Remove names from the DTO**

In `lib/auth/projects.ts`, replace the running branch, and remove the now-unused `employeeName` and `taskDesc` consts above it:

```ts
if (entry.status === "RUNNING") {
  // Live indicator only: clients see that work is happening, not who or on what.
  // Running time never counts toward client totals until approved.
  activeWorkers.push({
    employeeName: "Team member",
    taskDescription: "Working on project",
    startedAt: new Date(entry.startedAt).toISOString(),
  });
  continue;
}
```

Also remove `const isRunning = …`, which this makes unused.

- [ ] **Step 3: Strip emails from the assignments route**

```ts
const assignments = await projectService.getProjectAssignments(id);
if (user.role === "CLIENT") {
  return NextResponse.json(
    assignments.map((a) => ({ employeeId: a.employeeId, employee: { id: a.employee.id, name: a.employee.name } }))
  );
}
return NextResponse.json(assignments);
```

- [ ] **Step 4: Gate the new-project page**

In `app/(app)/projects/new/page.tsx`, add the imports and make this the first line of the component:

```ts
import { redirect } from "next/navigation";
import { checkPermission } from "@/lib/auth/session";
```
```ts
if (!(await checkPermission("projects:create"))) redirect("/projects");
```

- [ ] **Step 5: Gate and scope the edit page**

Replace the top of `app/(app)/projects/[id]/edit/page.tsx`:

```ts
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { roleHasPermission } from "@/lib/auth/permissions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSession();
  const project = user && roleHasPermission(user.role, "projects:edit") ? await getProjectById(id, user) : null;
  if (!project) return { title: "Edit Project" };
  return { title: `Edit ${project.name} — Priinteve Business OS` };
}
```

At the start of `EditProjectPage`, and change the first query so the read is scoped:

```ts
const user = await getSession();
if (!user) redirect("/login");
if (!roleHasPermission(user.role, "projects:edit")) redirect("/projects");
```
```ts
getProjectById(id, user),
```

Keep the existing `getProjectById` import and the other two queries. An employee not assigned to the project now gets a 404.

- [ ] **Step 6: Scope the detail page title**

In `app/(app)/projects/[id]/page.tsx`, import `getSession` alongside `requireAuth` and change `generateMetadata`:

```ts
const { id } = await params;
const user = await getSession();
const project = user ? await getProjectById(id, user) : null;
if (!project) return { title: "Project Not Found" };
```

- [ ] **Step 7: Verify**

Run: `npx tsc --noEmit` — Expected: no errors.
Run: `npx tsx scripts/test-client-redaction.ts` — Expected: PASS.
Run: `npx tsx scripts/test-client-role-assignments.ts` on the Neon branch — Expected: its existing checks pass.
Run: `ALLOW_TEST_WRITES=yes npx tsx scripts/test-client-access.ts` — Expected: project paths no longer leak. It may still fail on a task path, fixed in Task 4.

- [ ] **Step 8: Commit**

```bash
git add lib/services/projects.ts lib/auth/projects.ts "app/api/projects/[id]/assignments/route.ts" "app/(app)/projects"
git commit -m "fix(projects): stop sending internal project data to client logins"
```

---

### Task 4: Apply redaction to tasks

**Files:**
- Modify: `lib/services/tasks.ts:158-208, 554-575, 752-774, 798-802`
- Modify: `app/(app)/tasks/[id]/page.tsx`
- Modify: `app/api/tasks/[id]/route.ts:22`

**Interfaces:**
- Consumes: `redactBoardTaskForClient`, `redactTaskListItemForClient`, `redactTaskDetailForClient` from Task 2.
- Produces: `getTaskTimerContext(taskId, viewerId, viewerRole?)`.

`getTaskDetail` stays unredacted, because attachments, comments and the PATCH route use it for access checks. Display callers redact it.

`/api/projects/[id]/assignable-users` already returns only `id, name, role`, so it needs no change. Client-supplied links on **create** are not fixed here, because Phase 2 removes client task creation.

- [ ] **Step 1: Redact list and board**

In `lib/services/tasks.ts`, add the import:

```ts
import { redactBoardTaskForClient, redactTaskListItemForClient } from "@/lib/auth/client-redaction";
```

In `listTasks`, before the success return:

```ts
const visible = user?.role === "CLIENT" ? tasks.map((t) => redactTaskListItemForClient(t as TaskListItem) as typeof t) : tasks;
return { tasks: visible, total, page, pageSize: PAGE_SIZE };
```

In `listTasksForBoard`, replace the return inside `try`:

```ts
const tasks = await prisma.task.findMany({
  where,
  orderBy: [{ position: "asc" }, { createdAt: "asc" }],
  take: 500,
  include: BOARD_INCLUDE,
});
return user?.role === "CLIENT" ? tasks.map((t) => redactBoardTaskForClient(t) as typeof t) : tasks;
```

If the compiler reports a circular reference on `BoardTask` (its type derives from this function's return), annotate the query instead: define `type BoardTask = Prisma.TaskGetPayload<{ include: typeof BOARD_INCLUDE }>` above the function and remove the old `ReturnType` alias.

- [ ] **Step 2: Keep hidden links when a client saves**

In `updateTask`, add this above `prisma.task.update` (line 554):

```ts
// Clients don't receive these links, so what they submit can't be trusted to keep them.
const isClient = user?.role === "CLIENT";
```

Change the five link lines in the update's `data`:

```ts
customerId: isClient ? existing.customerId : data.customerId || null,
orderId: isClient ? existing.orderId : data.orderId || null,
quotationId: isClient ? existing.quotationId : data.quotationId || null,
invoiceId: isClient ? existing.invoiceId : data.invoiceId || null,
productionJobId: isClient ? existing.productionJobId : data.productionJobId || null,
```

Also change `reminder`, which clients don't receive either:

```ts
reminder: isClient ? existing.reminder : data.reminder ? new Date(data.reminder) : null,
```

- [ ] **Step 3: Hide who is working from the timer context and summary**

Change `getTaskTimerContext`:

```ts
export async function getTaskTimerContext(taskId: string, viewerId: string, viewerRole?: UserRole) {
```
```ts
running: running?.userId
  ? {
      userId: viewerRole === "CLIENT" ? "" : running.userId,
      userName: viewerRole === "CLIENT" ? "A team member" : running.user?.name ?? "Someone",
      startedAt: running.startedAt.toISOString(),
    }
  : null,
```

Add `UserRole` to the existing `@prisma/client` type import if it's missing.

In `getTaskTimeSummary`, replace the two identity lines of the map:

```ts
const hideIdentity = user.role === "CLIENT" && r.status === "RUNNING";
return {
  id: r.id,
  userId: hideIdentity ? null : r.userId,
  userName: hideIdentity ? "A team member" : r.user?.name ?? "Unknown",
```

Turn the arrow body into a block (`rows.map((r) => { … })`) and keep the remaining fields unchanged.

- [ ] **Step 4: Redact the task page**

In `app/(app)/tasks/[id]/page.tsx`:

```ts
import { redactTaskDetailForClient } from "@/lib/auth/client-redaction";
```
```ts
const rawTask = await getTaskDetail(id, user);
if (!rawTask) notFound();
const task = user.role === "CLIENT" ? redactTaskDetailForClient(rawTask) : rawTask;
```
```ts
getTaskTimerContext(task.id, user.id, user.role),
```

Wrap the Activity card so clients don't see it:

```tsx
{user.role !== "CLIENT" && (
  <Card>
    <CardHeader>
      <CardTitle className="text-sm font-semibold">Activity</CardTitle>
    </CardHeader>
    <CardContent>
      <ActivityTimeline items={task.activityLogs} />
    </CardContent>
  </Card>
)}
```

- [ ] **Step 5: Redact the GET route**

In `app/api/tasks/[id]/route.ts`:

```ts
import { redactTaskDetailForClient } from "@/lib/auth/client-redaction";
```
```ts
return NextResponse.json(user.role === "CLIENT" ? redactTaskDetailForClient(task) : task);
```

Leave PATCH and DELETE using the raw task.

- [ ] **Step 6: Verify**

Run: `npx tsc --noEmit` — Expected: no errors.
Run: `ALLOW_TEST_WRITES=yes npx tsx scripts/test-client-access.ts` — Expected: no leak messages. It may still fail on `inactive customer's client can't sign in`, fixed in Task 7.
Run: `npx tsx scripts/test-project-timer.ts` — Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/services/tasks.ts "app/(app)/tasks/[id]/page.tsx" "app/api/tasks/[id]/route.ts"
git commit -m "fix(tasks): stop sending internal task data to client logins"
```

---

### Task 5: Block clients from revenue data and audit Server Actions

**Files:**
- Modify: `lib/actions/dashboard.ts`

**Interfaces:**
- Consumes: `requireAuth`, `AuthorizationError` from `lib/auth/session.ts`.

- [ ] **Step 1: Block clients**

There's no dashboard permission and employees use this chart, so only clients are refused:

```ts
"use server";

import { getRevenueExpenseSeries, type RevenueRange } from "@/lib/services/dashboard";
import { AuthorizationError, requireAuth } from "@/lib/auth/session";

export async function getRevenueSeriesAction(range: RevenueRange) {
  const user = await requireAuth();
  if (user.role === "CLIENT") throw new AuthorizationError();
  return getRevenueExpenseSeries(range);
}
```

- [ ] **Step 2: Audit every Server Action**

Run in Git Bash:

```bash
for f in lib/actions/*.ts; do
  [ "$f" = "lib/actions/utils.ts" ] && continue
  a=$(grep -c "^export async function" "$f"); b=$(grep -c "await require\(Auth\|Permission\|Role\)(" "$f")
  echo "$f exported=$a guarded=$b"
done
```

Expected: `guarded` is at least `exported` in every file. Open any file where it's lower and report any action with no check, rather than fixing silently unless it's reachable by a client.

Then confirm by reading that the only actions a client's permissions pass (`tasks:*`, `projects:view`) are in `lib/actions/tasks.ts`, `task-comments.ts` and `attachments.ts`, and that their services scope by user. Also read `lib/actions/account.ts`, which uses `requireAuth` and must act only on the session's own user. Record the result in the PR description.

- [ ] **Step 3: Verify and commit**

Run: `npx tsc --noEmit` — Expected: no errors.

```bash
git add lib/actions/dashboard.ts
git commit -m "fix(dashboard): refuse revenue data for client logins"
```

An automated test can't easily call a Server Action by its generated ID, so this guard is checked by the staff dashboard still loading its chart, and by review.

---

### Task 6: Safe login redirect and equal login timing

**Files:**
- Create: `lib/auth/safe-redirect.ts`
- Create: `scripts/test-login-hardening.ts`
- Modify: `app/(auth)/login/page.tsx:24`
- Modify: `lib/auth/password.ts`
- Modify: `auth.ts:68-89`

**Interfaces:**
- Produces: `safeCallbackUrl(raw: string | null | undefined, fallback?: string): string`; `getDummyPasswordHash(): Promise<string>`.

- [ ] **Step 1: Write the failing test** (no database needed)

```ts
// scripts/test-login-hardening.ts
import assert from "node:assert";
import { safeCallbackUrl } from "../lib/auth/safe-redirect";
import { getDummyPasswordHash, verifyPassword } from "../lib/auth/password";

for (const bad of [null, undefined, "", "https://evil.com", "//evil.com", "/\\evil.com", "\\\\evil.com", "/\t/evil.com", "javascript:alert(1)", "evil.com"]) {
  assert.strictEqual(safeCallbackUrl(bad), "/dashboard", `refuses ${JSON.stringify(bad)}`);
}
assert.strictEqual(safeCallbackUrl("/projects/abc?tab=tasks#x"), "/projects/abc?tab=tasks#x");
assert.strictEqual(safeCallbackUrl("/projects"), "/projects");

(async () => {
  const hash = await getDummyPasswordHash();
  assert.strictEqual(hash.length, 60, "bcryptjs skips the compare for any other length, which defeats the timing protection");
  const started = Date.now();
  assert.strictEqual(await verifyPassword("anything", hash), false);
  assert(Date.now() - started > 20, "the dummy compare does real bcrypt work");
  assert.strictEqual(await getDummyPasswordHash(), hash, "the dummy hash is reused");
  console.log("PASS: test-login-hardening");
})();
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx tsx scripts/test-login-hardening.ts`
Expected: FAIL with `Cannot find module` for `safe-redirect`.

- [ ] **Step 3: Implement**

```ts
// lib/auth/safe-redirect.ts
const ORIGIN = "http://internal.invalid";

/** Only same-site relative paths are allowed, so a crafted login link can't send users elsewhere. */
export function safeCallbackUrl(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  try {
    const url = new URL(raw, ORIGIN);
    if (url.origin !== ORIGIN) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
```

Add to `lib/auth/password.ts`:

```ts
let dummyHash: Promise<string> | null = null;

/** A real hash at the same cost, compared when no usable account exists so login timing doesn't reveal that. */
export function getDummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword("not-a-real-password");
  return dummyHash;
}
```

In `app/(auth)/login/page.tsx`:

```ts
import { safeCallbackUrl } from "@/lib/auth/safe-redirect";
```
```ts
const callbackUrl = safeCallbackUrl(searchParams.get("callbackUrl"));
```

In `auth.ts`, import `getDummyPasswordHash` and replace lines 71–89 so every path does one real compare:

```ts
// Every path does one real compare, so timing doesn't reveal which accounts exist or are active.
if (!user || !user.passwordHash) {
  await verifyPassword(password, await getDummyPasswordHash());
  recordFailedLogin(email);
  return null;
}

const valid = await verifyPassword(password, user.passwordHash);
if (!valid || user.status !== "ACTIVE") {
  recordFailedLogin(email);
  return null;
}
```

- [ ] **Step 4: Verify and commit**

Run: `npx tsx scripts/test-login-hardening.ts` — Expected: `PASS: test-login-hardening`
Run: `npx tsc --noEmit` — Expected: no errors.

```bash
git add lib/auth/safe-redirect.ts lib/auth/password.ts scripts/test-login-hardening.ts auth.ts "app/(auth)/login/page.tsx"
git commit -m "fix(auth): validate login redirect and equalize login timing"
```

---

### Task 7: Client account rules

**Files:**
- Modify: `lib/validations/user.ts:3-15`
- Modify: `auth.ts` (user lookups and the `jwt` re-check)
- Create: `lib/auth/client-access.ts`
- Modify: `scripts/test-login-hardening.ts`

**Interfaces:**
- Produces: `isClientAccessBlocked(user: { role: UserRole; customer?: { status: CustomerStatus } | null }): boolean`

- [ ] **Step 1: Add failing tests**

Add to the imports of `scripts/test-login-hardening.ts`:

```ts
import { userFormSchema } from "../lib/validations/user";
import { isClientAccessBlocked } from "../lib/auth/client-access";
```

Add above the async block:

```ts
const baseUser = { name: "Test Client", email: "a@example.com", status: "ACTIVE", password: "" };
assert.strictEqual(userFormSchema.safeParse({ ...baseUser, role: "CLIENT" }).success, false, "client needs a customer");
assert.strictEqual(userFormSchema.safeParse({ ...baseUser, role: "CLIENT", customerId: "" }).success, false, "empty customer is refused");
assert.strictEqual(userFormSchema.safeParse({ ...baseUser, role: "CLIENT", customerId: "cust1" }).success, true);
assert.strictEqual(userFormSchema.safeParse({ ...baseUser, role: "EMPLOYEE" }).success, true, "staff don't need a customer");

assert.strictEqual(isClientAccessBlocked({ role: "CLIENT", customer: { status: "INACTIVE" } }), true);
assert.strictEqual(isClientAccessBlocked({ role: "CLIENT", customer: { status: "ACTIVE" } }), false);
assert.strictEqual(isClientAccessBlocked({ role: "CLIENT", customer: null }), false, "unlinked clients see the empty portal");
assert.strictEqual(isClientAccessBlocked({ role: "ADMIN", customer: { status: "INACTIVE" } }), false);
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx tsx scripts/test-login-hardening.ts`
Expected: FAIL with `Cannot find module` for `client-access`.

- [ ] **Step 3: Implement**

```ts
// lib/auth/client-access.ts
import type { CustomerStatus, UserRole } from "@prisma/client";

/** Deactivating a customer ends access for that customer's client logins. */
export function isClientAccessBlocked(user: { role: UserRole; customer?: { status: CustomerStatus } | null }): boolean {
  return user.role === "CLIENT" && user.customer?.status === "INACTIVE";
}
```

In `lib/validations/user.ts`, add to the end of the `userFormSchema` object, keeping `z.object` as is:

```ts
}).superRefine((data, ctx) => {
  if (data.role === "CLIENT" && !data.customerId) {
    ctx.addIssue({ code: "custom", path: ["customerId"], message: "Select the customer this client login belongs to." });
  }
});
```

In `auth.ts`, import `isClientAccessBlocked` and load the customer's status in `authorize`:

```ts
const user = await prisma.user.findUnique({
  where: { email },
  include: { customer: { select: { status: true } } },
});
```

Extend the check from Task 6:

```ts
if (!valid || user.status !== "ACTIVE" || isClientAccessBlocked(user)) {
```

In the `jwt` re-check:

```ts
select: { name: true, role: true, status: true, customerId: true, customer: { select: { status: true } } },
```
```ts
if (!current || current.status !== "ACTIVE" || isClientAccessBlocked(current)) return null;
```

- [ ] **Step 4: Check the form shows the error**

Open `features/users/user-form.tsx` and confirm the customer field renders its field error. If it doesn't, add the same error element the form's other fields use, since a silent refusal would be confusing.

- [ ] **Step 5: Verify and commit**

Run: `npx tsx scripts/test-login-hardening.ts` — Expected: PASS.
Run: `npx tsc --noEmit` — Expected: no errors.
Run: `ALLOW_TEST_WRITES=yes npx tsx scripts/test-client-access.ts` (restart `npm run dev` if `auth.ts` didn't hot-reload) — Expected: `PASS: test-client-access`.

```bash
git add lib/auth/client-access.ts lib/validations/user.ts auth.ts scripts/test-login-hardening.ts features/users/user-form.tsx
git commit -m "fix(auth): require a customer for client logins and block inactive customers"
```

---

### Task 8: Docs and full verification

**Files:**
- Modify: `docs/AUTHORIZATION.md`, `docs/PROJECTS.md`, `docs/TESTING.md`, `docs/STORAGE.md`

- [ ] **Step 1: Update docs to match the code**

- `docs/AUTHORIZATION.md`:
  - Pages and routes now send clients redacted data via `lib/auth/client-redaction.ts`.
  - Lockout exists (5 failures, 5 minutes, per instance).
  - JWT includes `customerId`.
  - `callbackUrl` is validated.
  - Inactive customers lose client access.
  - Revenue action refuses clients.
  - Employees can't open the edit page of unassigned projects.
- `docs/PROJECTS.md`: reconcile line 130 with `AUTHORIZATION.md:200`. Clients see that someone is working, not who or on what. Approved entries show the person's name and description. Fix the redaction statements at lines 98 and 134.
- `docs/TESTING.md`: add `test-client-access.ts` (needs a running server, a Neon branch and `ALLOW_TEST_WRITES=yes`), `test-client-redaction.ts` and `test-login-hardening.ts`.
- `docs/STORAGE.md:86`: remove the outdated statement that the task page is unscoped.

- [ ] **Step 2: Run the full check**

```bash
npx tsc --noEmit
npx eslint lib/auth/client-redaction.ts lib/auth/client-access.ts lib/auth/safe-redirect.ts lib/auth/password.ts lib/auth/projects.ts auth.ts lib/services/projects.ts lib/services/tasks.ts lib/validations/user.ts lib/actions/dashboard.ts "app/(auth)/login/page.tsx" "app/(app)/projects" "app/(app)/tasks/[id]/page.tsx" "app/api/tasks/[id]/route.ts" "app/api/projects/[id]/assignments/route.ts" scripts/test-client-access.ts scripts/test-client-redaction.ts scripts/test-login-hardening.ts
npm run build
npx tsx scripts/test-client-redaction.ts
npx tsx scripts/test-login-hardening.ts
ALLOW_TEST_WRITES=yes npx tsx scripts/test-client-access.ts
npx tsx scripts/test-client-role-assignments.ts
npx tsx scripts/test-project-timer.ts
npx tsx scripts/test-flow.ts
```

Expected: all pass, with no new ESLint errors. `npm run build` on Vercel runs `db push`, but locally `next build` doesn't. Report any failure with its output.

- [ ] **Step 3: Check in a browser, on the Neon branch**

- **Client:** project dashboard, project page (all tabs), task board, task page. Nothing crashes, the Activity card is gone, a running timer shows "Team member", no staff emails. `/projects/new` and `/projects/<id>/edit` redirect to `/projects`. Editing a task the client created still saves.
- **Employee:** projects list, assigned project edit works, unassigned project edit shows 404. Dashboard revenue chart still loads.
- **Admin:** everything unchanged, including project notes, audit trail, assignments and the revenue chart.
- **Login:** `/login?callbackUrl=https://evil.com` lands on the dashboard after sign-in. Marking a customer inactive signs its client out within about 60 seconds.
- **User form:** creating a CLIENT without a customer shows the error on that field.

- [ ] **Step 4: Commit**

```bash
git add docs/AUTHORIZATION.md docs/PROJECTS.md docs/TESTING.md docs/STORAGE.md
git commit -m "docs(auth): document client redaction and login hardening"
```
