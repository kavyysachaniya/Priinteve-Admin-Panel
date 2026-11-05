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
  clientVisible: true,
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
  tasks: [
    { ...baseTask, assignedTo: secretUser, createdBy: { id: "s", name: "n" }, mentions: [{ employee: { id: "e", name: SECRET } }] },
    { ...baseTask, id: "hidden", title: SECRET, clientVisible: false, assignedTo: secretUser, createdBy: { id: "s", name: "n" }, mentions: [] },
  ],
  timeEntries: [
    { id: "r", projectId: "p1", status: "RUNNING", startedAt: now, endedAt: null, durationSeconds: 0, approvedAt: null, userId: SECRET, taskId: SECRET, taskDescription: SECRET, notes: SECRET, flaggedForReview: SECRET, user: { id: SECRET, name: SECRET, email: SECRET }, task: { id: SECRET, title: SECRET } },
    { id: "h", projectId: "p1", status: "COMPLETED", startedAt: now, endedAt: now, durationSeconds: 60, approvedAt: now, userId: "u1", taskId: "hidden", taskDescription: SECRET, notes: SECRET, flaggedForReview: SECRET, user: { id: "u1", name: "Assignee", email: SECRET }, task: { id: "hidden", title: SECRET } },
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
assert.strictEqual(redactedProject.timeEntries[2].taskDescription, "Shared work", "approved work stays");
assert.strictEqual(redactedProject.tasks.length, 1, "unshared tasks are removed");
assert.strictEqual(redactedProject.timeEntries[1].taskDescription, null, "time on an unshared task says nothing about it");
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
