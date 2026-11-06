import { z } from "zod";
import { isValidCompanySlug } from "@/lib/company-host";

export const companyFormSchema = z.object({
  name: z.string().trim().min(2, "Company name is required").max(150),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidCompanySlug, "Use lowercase letters, numbers and hyphens. Some words, like www, are reserved."),
  adminName: z.string().trim().min(2, "Admin name is required").max(100),
  adminEmail: z.string().trim().toLowerCase().email("Enter a valid email"),
});

export type CompanyFormValues = z.infer<typeof companyFormSchema>;

export const companyIdSchema = z.string().trim().min(1).max(60);

/** Suggests a web address from a company name. */
export function slugFromName(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

export const accountPasswordSchema = z
  .object({
    token: z.string().trim().min(20).max(200),
    password: z.string().min(8, "Password must be at least 8 characters").max(100, "Password is too long"),
    confirmPassword: z.string().min(1, "Please confirm the password"),
  })
  .refine((d) => d.password === d.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });

export const forgotPasswordSchema = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email").max(200) });
