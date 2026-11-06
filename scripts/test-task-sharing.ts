// What a client can learn about a task, whichever route the information takes.
// Writes to the database in .env and removes its data afterwards; use a Neon branch.
import assert from "node:assert";
import { prisma } from "../lib/prisma";
import * as taskService from "../lib/services/tasks";
import { addTaskComment } from "../lib/services/task-comments";
import { confirmTaskAttachment } from "../lib/services/attachments";
import { ensureDueNotifications } from "../lib/services/notifications";
import { assertCanEditProject, updateProject } from "../lib/services/projects";
import { storageKey } from "../lib/services/storage";
import type { SessionUser } from "../lib/auth/session";

const ts = Date.now();

async function run() {
  const ids = { users: [] as string[], customers: [] as string[], projects: [] as string[] };
  try {
    const mkCustomer = async (name: string, phoneStart: string) => {
      const c = await prisma.customer.create({ data: { type: "BUSINESS", name: `${name} ${ts}`, phone: `${phoneStart}${String(ts).slice(-9)}`, status: "ACTIVE" } });
      ids.customers.push(c.id);
      return c;
    };
    const mkUser = async (name: string, role: "ADMIN" | "EMPLOYEE" | "CLIENT", customerId?: string): Promise<SessionUser> => {
      const u = await prisma.user.create({ data: { name: `${name}${ts}`, email: `${name}-sharing-${ts}@example.com`.toLowerCase(), role, status: "ACTIVE", customerId } });
      ids.users.push(u.id);
      return { id: u.id, name: u.name, email: u.email, role, customerId };
    };
    const mkProject = async (name: string, customerId: string | null) => {
      const p = await prisma.project.create({ data: { name: `${name} ${ts}`, customerId } });
      ids.projects.push(p.id);
      return p;
    };
    const notificationsFor = (userId: string, text: string) =>
      prisma.notification.count({ where: { userId, message: { contains: text } } });

    const customerA = await mkCustomer("A", "4");
    const customerB = await mkCustomer("B", "3");
    const admin = await mkUser("Admin", "ADMIN");
    const member = await mkUser("Member", "EMPLOYEE");
    const outsider = await mkUser("Outsider", "EMPLOYEE");
    const clientA = await mkUser("ClientA", "CLIENT", customerA.id);
    const clientB = await mkUser("ClientB", "CLIENT", customerB.id);
    const projectA = await mkProject("Project A", customerA.id);
    const projectB = await mkProject("Project B", customerB.id);
    const internalProject = await mkProject("Internal", null);
    await prisma.projectAssignment.create({ data: { projectId: projectA.id, employeeId: member.id, assignedById: admin.id } });

    // --- Due reminders follow sharing ---
    const dueToday = new Date();
    const hidden = await prisma.task.create({ data: { title: `Secret due ${ts}`, projectId: projectA.id, assignedToId: clientA.id, dueDate: dueToday } });
    const shared = await prisma.task.create({ data: { title: `Shared due ${ts}`, projectId: projectA.id, assignedToId: clientA.id, dueDate: dueToday, clientVisible: true } });
    await ensureDueNotifications(clientA.id);
    assert.strictEqual(await notificationsFor(clientA.id, hidden.title), 0, "no due reminder for an unshared task");
    assert.strictEqual(await notificationsFor(clientA.id, shared.title), 1, "due reminder for a shared task");

    // --- Sharing never survives a change of customer ---
    const move = await prisma.task.create({ data: { title: `Moving ${ts}`, projectId: projectA.id, clientVisible: true } });
    const moved = await taskService.updateTask(move.id, { ...taskService.taskToFormValues(move), projectId: projectB.id, mentionUserIds: [] }, admin);
    assert.strictEqual(moved.clientVisible, false, "moving to another customer unshares the task");
    assert.strictEqual(await taskService.getTaskDetail(move.id, clientB), null, "the new customer can't see it");

    const stay = await prisma.task.create({ data: { title: `Staying ${ts}`, projectId: projectA.id, clientVisible: true } });
    const kept = await taskService.updateTask(stay.id, { ...taskService.taskToFormValues(stay), title: `Staying edited ${ts}` }, admin);
    assert.strictEqual(kept.clientVisible, true, "ordinary edits keep sharing");

    const toInternal = await prisma.task.create({ data: { title: `To internal ${ts}`, projectId: projectA.id, clientVisible: true } });
    const nowInternal = await taskService.updateTask(toInternal.id, { ...taskService.taskToFormValues(toInternal), projectId: internalProject.id, mentionUserIds: [] }, admin);
    assert.strictEqual(nowInternal.clientVisible, false, "a project with no client can't have shared tasks");

    const created = await taskService.createTask({ ...taskService.taskToFormValues(stay), title: `New internal ${ts}`, projectId: internalProject.id, clientVisible: true, mentionUserIds: [], assigneeId: "", assignedToId: "" }, admin);
    assert.strictEqual(created.clientVisible, false, "can't create a shared task on a project with no client");

    // --- Changing a project's customer unshares its tasks ---
    const projectC = await mkProject("Project C", customerA.id);
    const onC = await prisma.task.create({ data: { title: `On C ${ts}`, projectId: projectC.id, clientVisible: true } });
    await updateProject(projectC.id, { name: projectC.name, code: "", description: "", status: "NOT_STARTED", priority: "MEDIUM", customerId: customerB.id, assignedToId: "", startDate: "", dueDate: "", notes: "" });
    assert.strictEqual((await prisma.task.findUniqueOrThrow({ where: { id: onC.id } })).clientVisible, false, "changing the project's customer unshares its tasks");

    // --- A former customer's client stops hearing about the task ---
    const wasShared = await prisma.task.create({ data: { title: `Former ${ts}`, projectId: projectA.id, clientVisible: true } });
    await addTaskComment(clientA, { taskId: wasShared.id, body: `Early comment ${ts}` });
    await prisma.task.update({ where: { id: wasShared.id }, data: { projectId: projectB.id } });
    await addTaskComment(admin, { taskId: wasShared.id, body: `After the move ${ts}`, internal: false });
    assert.strictEqual(await notificationsFor(clientA.id, `After the move ${ts}`), 0, "a former customer's client isn't notified");
    assert.strictEqual(await notificationsFor(clientB.id, `After the move ${ts}`), 1, "the current customer's client is");

    // --- Files: a client can't claim a key they didn't get an upload ticket for ---
    const fileTask = await prisma.task.create({ data: { title: `Files ${ts}`, projectId: projectA.id, clientVisible: true } });
    const staffKey = `${storageKey("tasks", fileTask.id)}/staff-upload/report.pdf`;
    await prisma.attachment.create({ data: { fileName: `report-${ts}.pdf`, fileUrl: "s3://test/x", entityType: "task", entityId: fileTask.id, storageKey: staffKey, uploadedById: admin.id } });
    await assert.rejects(confirmTaskAttachment(clientA, { taskId: fileTask.id, key: staffKey, fileName: "mine.pdf" }), /belong/, "a client can't claim a staff file's key");
    const ownKey = `${storageKey("tasks", fileTask.id)}/${clientA.id}/already/file.pdf`;
    await prisma.attachment.create({ data: { fileName: `own-${ts}.pdf`, fileUrl: "s3://test/x", entityType: "task", entityId: fileTask.id, storageKey: ownKey, uploadedById: clientA.id } });
    await assert.rejects(confirmTaskAttachment(clientA, { taskId: fileTask.id, key: ownKey, fileName: "again.pdf" }), /already/, "a key can't be recorded twice");

    // --- Employees can only change projects they can see ---
    const projectAValues = { name: projectA.name, code: "", description: "", status: "NOT_STARTED", priority: "MEDIUM", customerId: customerA.id, assignedToId: "", startDate: "", dueDate: "", notes: "" } as never as Parameters<typeof assertCanEditProject>[2];
    await assert.rejects(assertCanEditProject(projectA.id, outsider, projectAValues), "an unassigned employee can't edit a project");
    await assertCanEditProject(projectA.id, member, projectAValues);

    // --- Employees can only change tasks they can see ---
    const guarded = await prisma.task.create({ data: { title: `Guarded ${ts}`, projectId: projectA.id } });
    const values = taskService.taskToFormValues(guarded);
    await assert.rejects(taskService.updateTask(guarded.id, { ...values, clientVisible: true }, outsider), "outsider can't update");
    await assert.rejects(taskService.toggleTaskStatus(guarded.id, outsider), "outsider can't toggle");
    await assert.rejects(taskService.deleteTask(guarded.id, outsider), "outsider can't delete");
    const memberUpdate = await taskService.updateTask(guarded.id, { ...values, clientVisible: true }, member);
    assert.strictEqual(memberUpdate.clientVisible, true, "a project member can share");
    assert((await taskService.toggleTaskStatus(guarded.id, member)).status === "COMPLETED", "a project member can toggle");

    console.log("PASS: test-task-sharing");
  } finally {
    await prisma.attachment.deleteMany({ where: { fileName: { contains: String(ts) } } });
    await prisma.activityLog.deleteMany({ where: { OR: [{ projectId: { in: ids.projects } }, { userId: { in: ids.users } }] } });
    await prisma.notification.deleteMany({ where: { userId: { in: ids.users } } });
    await prisma.project.deleteMany({ where: { id: { in: ids.projects } } });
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
