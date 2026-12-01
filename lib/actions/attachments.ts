"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { friendlyError, type FormActionResult } from "@/lib/actions/utils";
import {
  attachmentConfirmSchema,
  attachmentUploadRequestSchema,
  expenseAttachmentConfirmSchema,
  expenseAttachmentUploadRequestSchema,
} from "@/lib/validations/attachments";
import {
  confirmExpenseAttachment,
  confirmTaskAttachment,
  deleteExpenseAttachment,
  deleteTaskAttachment,
  requestExpenseAttachmentUpload,
  requestTaskAttachmentUpload,
  setTaskAttachmentInternal,
} from "@/lib/services/attachments";
import { isStorageConfigured } from "@/lib/services/storage";

// Task attachments are uploaded in two steps: the browser asks for a presigned S3 URL,
// uploads the file directly to S3, then confirms so the attachment is recorded. Adding and
// removing files needs only `tasks:view`: the service checks the user can see the task.

export type AttachmentUploadTicket =
  | { success: true; key: string; uploadUrl: string; contentType: string }
  | { success: false; message: string };

export async function requestTaskAttachmentUploadAction(values: {
  taskId: string;
  fileName: string;
  mimeType: string;
  size: number;
}): Promise<AttachmentUploadTicket> {
  const user = await requirePermission("tasks:view");
  const parsed = attachmentUploadRequestSchema.safeParse(values);
  if (!parsed.success) return { success: false, message: parsed.error.issues[0]?.message ?? "Invalid file." };
  if (!isStorageConfigured()) return { success: false, message: "File storage isn't configured on the server." };
  try {
    return { success: true, ...(await requestTaskAttachmentUpload(user, parsed.data)) };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function confirmTaskAttachmentAction(values: { taskId: string; key: string; fileName: string; internal?: boolean }): Promise<FormActionResult> {
  const user = await requirePermission("tasks:view");
  const parsed = attachmentConfirmSchema.safeParse(values);
  if (!parsed.success) return { success: false, message: "Invalid upload." };
  try {
    const id = await confirmTaskAttachment(user, parsed.data);
    revalidatePath(`/tasks/${parsed.data.taskId}`);
    return { success: true, id };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function setTaskAttachmentInternalAction(attachmentId: string, internal: boolean): Promise<FormActionResult> {
  const user = await requirePermission("tasks:edit");
  const parsed = z.object({ attachmentId: z.string().min(1).max(40), internal: z.boolean() }).safeParse({ attachmentId, internal });
  if (!parsed.success) return { success: false, message: "Invalid file." };
  try {
    const taskId = await setTaskAttachmentInternal(user, parsed.data);
    revalidatePath(`/tasks/${taskId}`);
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function deleteTaskAttachmentAction(attachmentId: string, taskId: string): Promise<FormActionResult> {
  const user = await requirePermission("tasks:view");
  const parsed = z.object({ attachmentId: z.string().min(1).max(40), taskId: z.string().min(1).max(40) }).safeParse({ attachmentId, taskId });
  if (!parsed.success) return { success: false, message: "Invalid file." };
  try {
    await deleteTaskAttachment(user, parsed.data.attachmentId);
    revalidatePath(`/tasks/${parsed.data.taskId}`);
    return { success: true, message: "File removed" };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

// Expense bills (vendor bills and receipts) use the same two-step upload, gated by expenses:edit.

export async function requestExpenseAttachmentUploadAction(values: {
  expenseId: string;
  fileName: string;
  mimeType: string;
  size: number;
}): Promise<AttachmentUploadTicket> {
  const user = await requirePermission("expenses:edit");
  const parsed = expenseAttachmentUploadRequestSchema.safeParse(values);
  if (!parsed.success) return { success: false, message: parsed.error.issues[0]?.message ?? "Invalid file." };
  if (!isStorageConfigured()) return { success: false, message: "File storage isn't configured on the server." };
  try {
    return { success: true, ...(await requestExpenseAttachmentUpload(user, parsed.data)) };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function confirmExpenseAttachmentAction(values: { expenseId: string; key: string; fileName: string }): Promise<FormActionResult> {
  const user = await requirePermission("expenses:edit");
  const parsed = expenseAttachmentConfirmSchema.safeParse(values);
  if (!parsed.success) return { success: false, message: "Invalid upload." };
  try {
    const id = await confirmExpenseAttachment(user, parsed.data);
    revalidatePath(`/expenses/${parsed.data.expenseId}`);
    return { success: true, id };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function deleteExpenseAttachmentAction(attachmentId: string): Promise<FormActionResult> {
  const user = await requirePermission("expenses:edit");
  const parsed = z.string().min(1).max(40).safeParse(attachmentId);
  if (!parsed.success) return { success: false, message: "Invalid file." };
  try {
    const expenseId = await deleteExpenseAttachment(user, parsed.data);
    revalidatePath(`/expenses/${expenseId}`);
    return { success: true, message: "Bill removed" };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}
