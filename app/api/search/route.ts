import { NextResponse } from "next/server";
import { requireAuth, AuthorizationError } from "@/lib/auth/session";
import { toApiErrorResponse } from "@/lib/auth/api";
import { searchQuerySchema } from "@/lib/validations/search";
import { searchEverything } from "@/lib/services/search";

export const dynamic = "force-dynamic";

// The command bar (Ctrl+K). Each result group is permission-checked in the service.
// Clients are refused for now: their portal has its own navigation.
export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    if (user.role === "CLIENT") throw new AuthorizationError();

    const parsed = searchQuerySchema.safeParse({ q: new URL(request.url).searchParams.get("q") ?? "" });
    if (!parsed.success) return NextResponse.json({ groups: [] });

    const groups = await searchEverything(parsed.data.q, user);
    return NextResponse.json({ groups });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
