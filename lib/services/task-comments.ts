import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth/session";
import { logActivity } from "@/lib/services/activity";
import { createNotification } from "@/lib/services/notifications";
import { getTaskDetail, listTaskStaffRecipients, withoutClientsWhoCantSee } from "@/lib/services/tasks";

// Comments follow the task: anyone who can see a task (getTaskDetail applies the client,
// employee and admin scoping) can read and post. Only the author edits; the author or an
// admin deletes. Staff comments are internal unless shared; clients never receive internal ones,
// and their own comments are always shared.

async function visibleTask(taskId: string, user: SessionUser) {
  const task = await getTaskDetail(taskId, user);
  if (!task) throw new Error("That task could not be found.");
  return task;
}

export async function listTaskComments(taskId: string, user: SessionUser) {
  await visibleTask(taskId, user);
  return prisma.taskComment.findMany({
    where: { taskId, ...(user.role === "CLIENT" ? { internal: false } : {}) },
    select: {
      id: true,
      body: true,
      internal: true,
      authorId: true,
      editedAt: true,
      createdAt: true,
      author: { select: { id: true, name: true, role: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
}

export type TaskCommentRow = Awaited<ReturnType<typeof listTaskComments>>[number];

export async function addTaskComment(user: SessionUser, input: { taskId: string; body: string; internal?: boolean }) {
  const task = await visibleTask(input.taskId, user);
  const internal = user.role === "CLIENT" ? false : input.internal ?? true;
  const comment = await prisma.taskComment.create({
    data: { taskId: task.id, authorId: user.id, body: input.body, internal },
    select: { id: true },
  });

  await logActivity({
    type: "task.commented",
    message: `${user.name} commented on "${task.title}"`,
    entityType: "task",
    entityId: task.id,
    taskId: task.id,
    projectId: task.projectId,
    userId: user.id,
  });

  // Tell the people following the thread: the assignee, the creator, tagged people and earlier commenters.
  const earlier = await prisma.taskComment.findMany({
    where: { taskId: task.id },
    select: { authorId: true },
    distinct: ["authorId"],
  });
  const recipients = new Set<string>(earlier.map((c) => c.authorId));
  if (task.assignedToId) recipients.add(task.assignedToId);
  if (task.createdById) recipients.add(task.createdById);
  for (const m of task.mentions) recipients.add(m.employeeId);
  if (user.role === "CLIENT") {
    for (const id of await listTaskStaffRecipients(task)) recipients.add(id);
  }
  if (!internal && task.clientVisible && task.project?.customerId) {
    const clients = await prisma.user.findMany({
      where: { role: "CLIENT", status: "ACTIVE", customerId: task.project.customerId },
      select: { id: true },
    });
    for (const c of clients) recipients.add(c.id);
  }
  // An internal comment is hidden from clients however visible its task is.
  const audience = await withoutClientsWhoCantSee([...recipients], internal ? { clientVisible: false, project: null } : task);
  const notify = audience.filter((id) => id !== user.id);

  const preview = input.body.length > 120 ? `${input.body.slice(0, 117)}…` : input.body;
  await Promise.all(
    notify.map((userId) =>
      createNotification({
        userId,
        title: "New comment on a task",
        message: `${user.name} on "${task.title}": ${preview}`,
        type: "TASK_COMMENT",
        link: `/tasks/${task.id}`,
      }),
    ),
  );
  return comment.id;
}

/** Staff choose whether an existing comment is shared with the client. */
export async function setTaskCommentInternal(user: SessionUser, input: { commentId: string; internal: boolean }) {
  if (user.role === "CLIENT") throw new Error("Only the team can change who sees a comment.");
  const comment = await prisma.taskComment.findUnique({ where: { id: input.commentId }, select: { id: true, taskId: true } });
  if (!comment) throw new Error("That comment could not be found.");
  await visibleTask(comment.taskId, user);
  await prisma.taskComment.update({ where: { id: comment.id }, data: { internal: input.internal } });
  await logActivity({
    type: input.internal ? "task.comment_made_internal" : "task.comment_shared",
    message: `${user.name} ${input.internal ? "hid a comment from" : "shared a comment with"} the client`,
    entityType: "task",
    entityId: comment.taskId,
    taskId: comment.taskId,
    userId: user.id,
  });
  return comment.taskId;
}

export async function updateTaskComment(user: SessionUser, input: { commentId: string; body: string }) {
  const comment = await prisma.taskComment.findUnique({
    where: { id: input.commentId },
    select: { id: true, taskId: true, authorId: true, internal: true },
  });
  if (!comment || (user.role === "CLIENT" && comment.internal)) throw new Error("That comment could not be found.");
  await visibleTask(comment.taskId, user);
  if (comment.authorId !== user.id) throw new Error("You can only edit your own comments.");
  await prisma.taskComment.update({ where: { id: comment.id }, data: { body: input.body, editedAt: new Date() } });
  return comment.taskId;
}

export async function deleteTaskComment(user: SessionUser, commentId: string) {
  const comment = await prisma.taskComment.findUnique({
    where: { id: commentId },
    select: { id: true, taskId: true, authorId: true, internal: true },
  });
  if (!comment || (user.role === "CLIENT" && comment.internal)) throw new Error("That comment could not be found.");
  await visibleTask(comment.taskId, user);
  if (comment.authorId !== user.id && user.role !== "ADMIN") {
    throw new Error("Only the author or an admin can delete this comment.");
  }
  await prisma.taskComment.delete({ where: { id: comment.id } });
  return comment.taskId;
}
