import { currentCompany } from "@/lib/company-context";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { DEFAULT_COMPANY_NAME, getCompanySettings, getCompanySettingsForEditing, updateCompanySettings } from "@/lib/services/settings";
import { sniffImageType, validateBrandAsset, validateLetterheadMargins, type BrandAssetKind, type LetterheadKind } from "@/lib/branding";

// Company branding: name, colour and images. Images are small (2 MB at most) and live in the
// database, so a company needs no file storage set up, and they're served from this site so PDF
// export can capture them. The URL carries a version so a new upload shows straight away.

export type BrandAssetUrls = Record<BrandAssetKind, string | null>;

export interface Branding {
  name: string;
  tagline: string | null;
  brandColor: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  /** Shows the platform owner's admins the Companies screen. requirePlatformOwner() is the real check. */
  isPlatformOwner: boolean;
}

export async function getBrandAssetUrls(): Promise<BrandAssetUrls> {
  const rows = await prisma.companyAsset.findMany({ select: { kind: true, updatedAt: true } });
  const urls: BrandAssetUrls = { logo: null, favicon: null, signature: null, stamp: null, letterhead: null, invoiceLetterhead: null };
  for (const row of rows) {
    if (row.kind in urls) urls[row.kind as BrandAssetKind] = `/api/branding/${row.kind}?v=${row.updatedAt.getTime()}`;
  }
  return urls;
}

/** What every page shows, signed in or not. Holds nothing private. Read once per request. */
export const getBranding = cache(async (): Promise<Branding> => {
  try {
    const [settings, urls, company] = await Promise.all([getCompanySettings(), getBrandAssetUrls(), currentCompany()]);
    return {
      name: settings.name,
      tagline: settings.tagline,
      brandColor: settings.brandColor,
      logoUrl: urls.logo,
      faviconUrl: urls.favicon,
      isPlatformOwner: company.isPlatformOwner,
    };
  } catch (err) {
    console.error("Error fetching branding:", err);
    return { name: DEFAULT_COMPANY_NAME, tagline: null, brandColor: null, logoUrl: null, faviconUrl: null, isPlatformOwner: false };
  }
});

export async function getBrandAsset(kind: BrandAssetKind) {
  return prisma.companyAsset.findFirst({ where: { kind }, select: { mimeType: true, data: true } });
}

export async function saveBrandAsset(kind: BrandAssetKind, bytes: Uint8Array) {
  const problem = validateBrandAsset(bytes);
  if (problem) throw new Error(problem);
  const mimeType = sniffImageType(bytes) as string;
  const data = Buffer.from(bytes);
  const { id: companyId } = await currentCompany();
  await prisma.companyAsset.upsert({ where: { companyId_kind: { companyId, kind } }, create: { kind, mimeType, data }, update: { mimeType, data } });
}

export async function removeBrandAsset(kind: BrandAssetKind) {
  await prisma.companyAsset.deleteMany({ where: { kind } });
}

export async function setBrandColor(brandColor: string | null) {
  await updateCompanySettings({ brandColor });
}

export async function setLetterheadMargins(kind: LetterheadKind, topMm: number, bottomMm: number) {
  const problem = validateLetterheadMargins(topMm, bottomMm);
  if (problem) throw new Error(problem);
  await updateCompanySettings(
    kind === "invoiceLetterhead"
      ? { invoiceLetterheadTopMm: topMm, invoiceLetterheadBottomMm: bottomMm }
      : { letterheadTopMm: topMm, letterheadBottomMm: bottomMm },
  );
}

export async function completeCompanySetup() {
  const settings = await getCompanySettingsForEditing();
  if (settings.name === DEFAULT_COMPANY_NAME) throw new Error("Save your company's name before finishing setup.");
  await updateCompanySettings({ setupCompletedAt: new Date() });
}

/** A database error counts as complete, so it can never send an admin to a blank setup form. */
export async function isCompanySetupComplete() {
  try {
    return Boolean((await getCompanySettingsForEditing()).setupCompletedAt);
  } catch (err) {
    console.error("Error checking company setup:", err);
    return true;
  }
}
