"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { friendlyError, type FormActionResult } from "@/lib/actions/utils";
import { completeCompanySetup, removeBrandAsset, saveBrandAsset, setBrandColor, setLetterheadMargins } from "@/lib/services/branding";
import { letterheadMarginsSchema } from "@/lib/validations/settings";
import { BRAND_ASSET_KINDS, normalizeBrandColor } from "@/lib/branding";

const kindSchema = z.enum(BRAND_ASSET_KINDS);

// Branding shows on every page, so changes refresh the whole app.
const refreshApp = () => revalidatePath("/", "layout");

export async function uploadBrandAssetAction(formData: FormData): Promise<FormActionResult> {
  await requirePermission("settings:edit");
  const kind = kindSchema.safeParse(formData.get("kind"));
  const file = formData.get("file");
  if (!kind.success || !(file instanceof File)) return { success: false, message: "Choose an image to upload." };
  try {
    await saveBrandAsset(kind.data, new Uint8Array(await file.arrayBuffer()));
    refreshApp();
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function removeBrandAssetAction(kind: string): Promise<FormActionResult> {
  await requirePermission("settings:edit");
  const parsed = kindSchema.safeParse(kind);
  if (!parsed.success) return { success: false, message: "Unknown image." };
  try {
    await removeBrandAsset(parsed.data);
    refreshApp();
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

/** Pass an empty string to go back to the default colour. */
export async function setBrandColorAction(color: string): Promise<FormActionResult> {
  await requirePermission("settings:edit");
  const brandColor = normalizeBrandColor(color);
  if (color.trim() && !brandColor) return { success: false, message: "Enter a colour like #2563eb." };
  try {
    await setBrandColor(brandColor);
    refreshApp();
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function setLetterheadMarginsAction(input: unknown): Promise<FormActionResult> {
  await requirePermission("settings:edit");
  const parsed = letterheadMarginsSchema.safeParse(input);
  if (!parsed.success) return { success: false, message: "Enter margins as whole numbers." };
  try {
    await setLetterheadMargins(parsed.data.kind, parsed.data.topMm, parsed.data.bottomMm);
    refreshApp();
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}

export async function completeSetupAction(): Promise<FormActionResult> {
  await requirePermission("settings:edit");
  try {
    await completeCompanySetup();
    refreshApp();
    return { success: true };
  } catch (err) {
    return { success: false, message: friendlyError(err) };
  }
}
