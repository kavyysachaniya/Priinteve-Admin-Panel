import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth/session";
import { logActivity } from "@/lib/services/activity";
import { getTaskDetail, listTaskStaffRecipients } from "@/lib/services/tasks";
import { createNotification } from "@/lib/services/notifications";
import { getExpenseDetail } from "@/lib/services/expenses";
import {
  createDownloadUrl,
  createUploadUrl,
  deleteObjectQuietly,
  headObject,
  isPanelKey,
  safeFileName,
  storageKey,
  storageUrl,
} from "@/lib/services/storage";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TYPES, resolveAttachmentType } from "@/lib/validations/attachments";

// Task attachments stored in S3. Access follows the task: whoever can see a task can add files
// and download them, except that clients never receive internal files. Staff files are internal
// unless shared; clients' files are always shared. Admins or the uploader can remove a file.

const ENTITY = "task";

async function visibleTask(taskId: string, user: SessionUser) {
  const task = await getTaskDetail(taskId, user);
  if (!task) throw new Error("That task could not be found.");
  return task;
}

const taskPrefix = (taskId: string) => storageKey("tasks", taskId);
/** Each upload ticket is tied to the person it was issued to, so nobody can claim another's file. */
const uploaderPrefix = (taskId: string, userId: string) => `${taskPrefix(taskId)}/${userId}/`;

export async function listTaskAttachments(taskId: string, user: SessionUser) {
  return prisma.attachment.findMany({
    where: { entityType: ENTITY, entityId: taskId, storageKey: { not: null }, ...(user.role === "CLIENT" ? { internal: false } : {}) },
    select: { id: true, fileName: true, fileSize: true, mimeType: true, uploadedById: true, internal: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
}

export type TaskAttachmentRow = Awaited<ReturnType<typeof listTaskAttachments>>[number];

/** Step 1: check access and type, then return a presigned PUT for the browser. */
export async function requestTaskAttachmentUpload(
  user: SessionUser,
  input: { taskId: string; fileName: string; mimeType: string; size: number },
) {
  const task = await visibleTask(input.taskId, user);
  const contentType = resolveAttachmentType(input.fileName, input.mimeType);
  if (!contentType) throw new Error("Only images (PNG, JPG, WebP, GIF), PDF, Word (DOC, DOCX) and XML files can be attached.");

  const key = `${uploaderPrefix(task.id, user.id)}${randomUUID()}/${safeFileName(input.fileName)}`;
  return { key, contentType, uploadUrl: await createUploadUrl(key, contentType) };
}

/** Step 2: after the browser upload, verify the object and record it. */
export async function confirmTaskAttachment(
  user: SessionUser,
  input: { taskId: string; key: string; fileName: string; internal?: boolean },
) {
  const task = await visibleTask(input.taskId, user);
  if (!isPanelKey(input.key) || !input.key.startsWith(uploaderPrefix(task.id, user.id))) {
    throw new Error("That upload doesn't belong to this task.");
  }
  const alreadyRecorded = await prisma.attachment.findFirst({ where: { storageKey: input.key }, select: { id: true } });
  if (alreadyRecorded) throw new Error("That file has already been added.");

  const head = await headObject(input.key);
  if (!head) throw new Error("The upload didn't reach storage. Please try again.");
  const contentType = head.contentType && ATTACHMENT_TYPES[head.contentType] ? head.contentType : null;
  if (!contentType || head.size > ATTACHMENT_MAX_BYTES) {
    await deleteObjectQuietly(input.key);
    throw new Error("That file isn't allowed.");
  }

  const fileName = input.fileName.trim().slice(0, 200);
  const attachment = await prisma.attachment.create({
    data: {
      fileName,
      fileUrl: storageUrl(input.key),
      fileSize: head.size,
      mimeType: contentType,
      entityType: ENTITY,
      entityId: task.id,
      storageKey: input.key,
      uploadedById: user.id,
      internal: user.role === "CLIENT" ? false : input.internal ?? true,
    },
  });
  await logActivity({
    type: "task.attachment_added",
    message: `File "${fileName}" attached`,
    entityType: "task",
    entityId: task.id,
    taskId: task.id,
    userId: user.id,
  });
  if (user.role === "CLIENT") {
    await Promise.all(
      (await listTaskStaffRecipients(task)).map((userId) =>
        createNotification({
          userId,
          title: "New file on a task",
          message: `${user.name} added "${fileName}" to "${task.title}"`,
          type: "TASK_COMMENT",
          link: `/tasks/${task.id}`,
        }),
      ),
    );
  }
  return attachment.id;
}

async function attachmentForUser(user: SessionUser, attachmentId: string) {
  const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment || attachment.entityType !== ENTITY || !attachment.storageKey || (user.role === "CLIENT" && attachment.internal)) {
    throw new Error("That file could not be found.");
  }
  await visibleTask(attachment.entityId, user);
  return attachment as typeof attachment & { storageKey: string };
}

/** A 5-minute download link. Images and PDFs open in the browser; other types download. */
export async function getTaskAttachmentDownloadUrl(user: SessionUser, attachmentId: string) {
  const attachment = await attachmentForUser(user, attachmentId);
  const inline = attachment.mimeType ? ATTACHMENT_TYPES[attachment.mimeType]?.inline ?? false : false;
  return createDownloadUrl(attachment.storageKey, attachment.fileName, {
    inline,
    contentType: attachment.mimeType ?? undefined,
  });
}

/** Staff choose whether an existing file is shared with the client. */
export async function setTaskAttachmentInternal(user: SessionUser, input: { attachmentId: string; internal: boolean }) {
  if (user.role === "CLIENT") throw new Error("Only the team can change who sees a file.");
  const attachment = await attachmentForUser(user, input.attachmentId);
  await prisma.attachment.update({ where: { id: attachment.id }, data: { internal: input.internal } });
  await logActivity({
    type: input.internal ? "task.attachment_made_internal" : "task.attachment_shared",
    message: `${user.name} ${input.internal ? "hid" : "shared"} file "${attachment.fileName}" ${input.internal ? "from" : "with"} the client`,
    entityType: "task",
    entityId: attachment.entityId,
    taskId: attachment.entityId,
    userId: user.id,
  });
  return attachment.entityId;
}

export async function deleteTaskAttachment(user: SessionUser, attachmentId: string) {
  const attachment = await attachmentForUser(user, attachmentId);
  if (user.role !== "ADMIN" && attachment.uploadedById !== user.id) {
    throw new Error("Only the person who added this file or an admin can remove it.");
  }
  await prisma.attachment.delete({ where: { id: attachment.id } });
  await deleteObjectQuietly(attachment.storageKey);
  await logActivity({
    type: "task.attachment_removed",
    message: `File "${attachment.fileName}" removed`,
    entityType: "task",
    entityId: attachment.entityId,
    taskId: attachment.entityId,
    userId: user.id,
  });
}

// ---------------------------------------------------------------------------
// Expense bills: vendor bills and receipts kept with an expense. Same S3 flow as task files.
// Access follows the expenses permissions, which the actions and the download route check.
// ---------------------------------------------------------------------------

const EXPENSE_ENTITY = "expense";

async function existingExpense(expenseId: string) {
  const expense = await getExpenseDetail(expenseId);
  if (!expense) throw new Error("That expense could not be found.");
  return expense;
}

const expenseUploaderPrefix = (expenseId: string, userId: string) => `${storageKey("expenses", expenseId)}/${userId}/`;

export async function listExpenseAttachments(expenseId: string) {
  return prisma.attachment.findMany({
    where: { entityType: EXPENSE_ENTITY, entityId: expenseId, storageKey: { not: null } },
    select: { id: true, fileName: true, fileSize: true, mimeType: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
}

export async function requestExpenseAttachmentUpload(
  user: SessionUser,
  input: { expenseId: string; fileName: string; mimeType: string; size: number },
) {
  const expense = await existingExpense(input.expenseId);
  const contentType = resolveAttachmentType(input.fileName, input.mimeType);
  if (!contentType) throw new Error("Only images (PNG, JPG, WebP, GIF), PDF, Word (DOC, DOCX) and XML files can be attached.");

  const key = `${expenseUploaderPrefix(expense.id, user.id)}${randomUUID()}/${safeFileName(input.fileName)}`;
  return { key, contentType, uploadUrl: await createUploadUrl(key, contentType) };
}

export async function confirmExpenseAttachment(user: SessionUser, input: { expenseId: string; key: string; fileName: string }) {
  const expense = await existingExpense(input.expenseId);
  if (!isPanelKey(input.key) || !input.key.startsWith(expenseUploaderPrefix(expense.id, user.id))) {
    throw new Error("That upload doesn't belong to this expense.");
  }
  const alreadyRecorded = await prisma.attachment.findFirst({ where: { storageKey: input.key }, select: { id: true } });
  if (alreadyRecorded) throw new Error("That file has already been added.");

  const head = await headObject(input.key);
  if (!head) throw new Error("The upload didn't reach storage. Please try again.");
  const contentType = head.contentType && ATTACHMENT_TYPES[head.contentType] ? head.contentType : null;
  if (!contentType || head.size > ATTACHMENT_MAX_BYTES) {
    await deleteObjectQuietly(input.key);
    throw new Error("That file isn't allowed.");
  }

  const fileName = input.fileName.trim().slice(0, 200);
  const attachment = await prisma.attachment.create({
    data: {
      fileName,
      fileUrl: storageUrl(input.key),
      fileSize: head.size,
      mimeType: contentType,
      entityType: EXPENSE_ENTITY,
      entityId: expense.id,
      storageKey: input.key,
      uploadedById: user.id,
    },
  });
  await logActivity({
    type: "expense.bill_added",
    message: `Bill "${fileName}" attached to ${expense.number}`,
    entityType: "expense",
    entityId: expense.id,
    expenseId: expense.id,
    userId: user.id,
  });
  return attachment.id;
}

async function expenseAttachment(attachmentId: string) {
  const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId } });
  if (!attachment || attachment.entityType !== EXPENSE_ENTITY || !attachment.storageKey) {
    throw new Error("That file could not be found.");
  }
  return attachment as typeof attachment & { storageKey: string };
}

/** A 5-minute link. Images and PDFs open in the browser; other types download. */
export async function getExpenseAttachmentDownloadUrl(attachmentId: string) {
  const attachment = await expenseAttachment(attachmentId);
  const inline = attachment.mimeType ? ATTACHMENT_TYPES[attachment.mimeType]?.inline ?? false : false;
  return createDownloadUrl(attachment.storageKey, attachment.fileName, {
    inline,
    contentType: attachment.mimeType ?? undefined,
  });
}

/** Returns the expense id, so the caller can refresh its page. */
export async function deleteExpenseAttachment(user: SessionUser, attachmentId: string) {
  const attachment = await expenseAttachment(attachmentId);
  await prisma.attachment.delete({ where: { id: attachment.id } });
  await deleteObjectQuietly(attachment.storageKey);
  await logActivity({
    type: "expense.bill_removed",
    message: `Bill "${attachment.fileName}" removed`,
    entityType: "expense",
    entityId: attachment.entityId,
    expenseId: attachment.entityId,
    userId: user.id,
  });
  return attachment.entityId;
}
