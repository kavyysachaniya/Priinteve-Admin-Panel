import { prisma } from "@/lib/prisma";
import type { CompanySettings, Prisma } from "@prisma/client";

export const DEFAULT_COMPANY_NAME = "Your Company";

const DEFAULT_SETTINGS: CompanySettings = {
  id: "",
  companyId: "",
  name: DEFAULT_COMPANY_NAME,
  tagline: null,
  logoUrl: null,
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  pincode: "",
  phone: "",
  email: "",
  website: "",
  gstin: "",
  pan: "",
  bankName: "",
  bankAccountName: "",
  bankAccountNumber: "",
  bankIfsc: "",
  bankBranch: "",
  quotationTerms:
    "1. Prices are valid until the date mentioned above.\n2. 50% advance payment required to begin work.\n3. Delivery timelines begin after design/content approval.",
  invoiceTerms:
    "1. Payment due within the stated due date.\n2. Please share the payment reference after transfer.\n3. Goods once sold / services rendered are not refundable.",
  defaultGstRate: 18,
  defaultValidityDays: 15,
  defaultDueDays: 15,
  brandColor: null,
  setupCompletedAt: null,
  letterheadTopMm: 45,
  letterheadBottomMm: 25,
  invoiceLetterheadTopMm: 45,
  invoiceLetterheadBottomMm: 25,
  updatedAt: new Date(),
};

/** The database supplies the id and the company. */
function newCompanySettings() {
  const { id: _id, companyId: _companyId, ...data } = DEFAULT_SETTINGS;
  return data;
}

/** Returns the single CompanySettings row, creating it with sensible defaults on first access. */
export async function getCompanySettings(): Promise<CompanySettings> {
  try {
    const existing = await prisma.companySettings.findFirst();
    if (existing) return existing;
    return await prisma.companySettings.create({ data: newCompanySettings() });
  } catch (err) {
    console.error("Error fetching company settings:", err);
    return DEFAULT_SETTINGS;
  }
}

/** For forms that save settings: fails on a database error rather than showing blank details to overwrite. */
export async function getCompanySettingsForEditing(): Promise<CompanySettings> {
  return (await prisma.companySettings.findFirst()) ?? prisma.companySettings.create({ data: newCompanySettings() });
}

export async function updateCompanySettings(data: Prisma.CompanySettingsUpdateInput) {
  const existing = await getCompanySettings();
  return prisma.companySettings.update({ where: { id: existing.id }, data });
}
