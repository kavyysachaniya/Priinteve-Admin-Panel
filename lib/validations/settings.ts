import { z } from "zod";
import type { CompanySettings } from "@prisma/client";
import { LETTERHEAD_KINDS } from "@/lib/branding";

export const letterheadMarginsSchema = z.object({
  kind: z.enum(LETTERHEAD_KINDS).default("letterhead"),
  topMm: z.number().int(),
  bottomMm: z.number().int(),
});

export const companySettingsFormSchema = z.object({
  name: z.string().trim().min(2, "Company name is required").max(150),
  tagline: z.string().trim().max(150).optional().or(z.literal("")),
  addressLine1: z.string().trim().max(200).optional().or(z.literal("")),
  addressLine2: z.string().trim().max(200).optional().or(z.literal("")),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  state: z.string().trim().max(100).optional().or(z.literal("")),
  pincode: z.string().trim().max(10).optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  website: z.string().trim().max(150).optional().or(z.literal("")),
  gstin: z.string().trim().toUpperCase().max(15).optional().or(z.literal("")),
  pan: z.string().trim().toUpperCase().max(10).optional().or(z.literal("")),
  bankName: z.string().trim().max(100).optional().or(z.literal("")),
  bankAccountName: z.string().trim().max(150).optional().or(z.literal("")),
  bankAccountNumber: z.string().trim().max(30).optional().or(z.literal("")),
  bankIfsc: z.string().trim().toUpperCase().max(15).optional().or(z.literal("")),
  bankBranch: z.string().trim().max(100).optional().or(z.literal("")),
  quotationTerms: z.string().trim().max(2000).optional().or(z.literal("")),
  invoiceTerms: z.string().trim().max(2000).optional().or(z.literal("")),
  defaultGstRate: z.coerce.number().min(0).max(100),
  defaultValidityDays: z.coerce.number().int().positive(),
  defaultDueDays: z.coerce.number().int().positive(),
});

export type CompanySettingsFormValues = z.infer<typeof companySettingsFormSchema>;

export function companySettingsToFormValues(settings: CompanySettings): CompanySettingsFormValues {
  return {
    name: settings.name,
    tagline: settings.tagline ?? "",
    addressLine1: settings.addressLine1 ?? "",
    addressLine2: settings.addressLine2 ?? "",
    city: settings.city ?? "",
    state: settings.state ?? "",
    pincode: settings.pincode ?? "",
    phone: settings.phone ?? "",
    email: settings.email ?? "",
    website: settings.website ?? "",
    gstin: settings.gstin ?? "",
    pan: settings.pan ?? "",
    bankName: settings.bankName ?? "",
    bankAccountName: settings.bankAccountName ?? "",
    bankAccountNumber: settings.bankAccountNumber ?? "",
    bankIfsc: settings.bankIfsc ?? "",
    bankBranch: settings.bankBranch ?? "",
    quotationTerms: settings.quotationTerms ?? "",
    invoiceTerms: settings.invoiceTerms ?? "",
    defaultGstRate: settings.defaultGstRate,
    defaultValidityDays: settings.defaultValidityDays,
    defaultDueDays: settings.defaultDueDays,
  };
}

export const numberingFormSchema = z.object({
  quotationPrefix: z.string().trim().min(1, "Required").max(10),
  invoicePrefix: z.string().trim().min(1, "Required").max(10),
});

export type NumberingFormValues = z.infer<typeof numberingFormSchema>;
