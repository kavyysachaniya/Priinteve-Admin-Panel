"use server";

import { revalidatePath } from "next/cache";
import * as userService from "@/lib/services/users";
import { logActivity } from "@/lib/services/activity";
import { sendInviteEmail } from "@/lib/services/account-tokens";
import { userFormSchema, changePasswordSchema } from "@/lib/validations/user";
import { flattenZodError, friendlyError, type FormActionResult } from "@/lib/actions/utils";
import { requirePermission, requireAuth } from "@/lib/auth/session";

export type { FormActionResult };

export async function createUserAction(values: unknown): Promise<FormActionResult> {
  await requirePermission("users:manage");
  const session = await requireAuth();

  const parsed = userFormSchema.safeParse(values);
  if (!parsed.success) {
    return { success: false, message: "Please fix the highlighted fields.", fieldErrors: flattenZodError(parsed.error) };
  }

  const { password, ...data } = parsed.data;

  try {
    const user = await userService.createUser({
      ...data,
      password: password || undefined,
      createdById: session.id,
    });
    revalidatePath("/users");
    if (password) return { success: true, id: user.id };

    // No password given: they choose their own through an emailed invite.
    try {
      await sendInviteEmail(user);
      return { success: true, id: user.id, message: `Invite sent to ${user.email}.` };
    } catch (err) {
      console.error("Error sending user invite:", err);
      return { success: true, id: user.id, message: "User created, but the invite email failed. Edit the user to set a password." };
    }
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function updateUserAction(id: string, values: unknown): Promise<FormActionResult> {
  const session = await requirePermission("users:manage");

  const parsed = userFormSchema.safeParse(values);
  if (!parsed.success) {
    return { success: false, message: "Please fix the highlighted fields.", fieldErrors: flattenZodError(parsed.error) };
  }

  try {
    const { password, ...data } = parsed.data;
    if (session.id === id && data.status !== "ACTIVE") {
      return { success: false, message: "You cannot deactivate your own account." };
    }
    const before = await userService.getUserById(id);
    await userService.updateUser(id, { ...data, password: password || undefined });
    const changes = [
      before?.role !== data.role ? `role to ${data.role}` : null,
      before?.status !== data.status ? `status to ${data.status}` : null,
      password ? "password" : null,
    ].filter(Boolean);
    if (changes.length > 0) {
      await logActivity({ type: "user.access_changed", message: `${session.name} changed ${data.name}'s ${changes.join(", ")}`, entityType: "user", entityId: id, userId: session.id });
    }
    revalidatePath("/users");
    revalidatePath(`/users/${id}`);
    return { success: true, id };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function changePasswordAction(id: string, values: unknown): Promise<FormActionResult> {
  const session = await requirePermission("users:manage");

  const parsed = changePasswordSchema.safeParse(values);
  if (!parsed.success) {
    return { success: false, message: "Please fix the highlighted fields.", fieldErrors: flattenZodError(parsed.error) };
  }

  try {
    await userService.updateUser(id, { password: parsed.data.password });
    await logActivity({ type: "user.access_changed", message: `${session.name} reset a user's password`, entityType: "user", entityId: id, userId: session.id });
    revalidatePath(`/users/${id}`);
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function deactivateUserAction(id: string): Promise<FormActionResult> {
  await requirePermission("users:manage");
  const session = await requireAuth();

  if (session.id === id) {
    return { success: false, message: "You cannot deactivate your own account." };
  }

  try {
    await userService.deactivateUser(id);
    revalidatePath("/users");
    revalidatePath(`/users/${id}`);
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function activateUserAction(id: string): Promise<FormActionResult> {
  await requirePermission("users:manage");
  try {
    await userService.activateUser(id);
    revalidatePath("/users");
    revalidatePath(`/users/${id}`);
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}
