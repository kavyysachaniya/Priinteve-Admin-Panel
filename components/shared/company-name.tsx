import { getBranding } from "@/lib/services/branding";

/** The company's name, for report headings rendered on the server. */
export async function CompanyName() {
  const { name } = await getBranding();
  return <>{name}</>;
}
