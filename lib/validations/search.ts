import { z } from "zod";

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2, "Type at least 2 characters").max(100),
});

export type SearchResult = { id: string; title: string; subtitle: string | null; href: string };
export type SearchGroup = { label: string; results: SearchResult[] };
