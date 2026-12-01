import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/session";
import { toApiErrorResponse } from "@/lib/auth/api";
import { getExpenseAttachmentDownloadUrl } from "@/lib/services/attachments";

export const dynamic = "force-dynamic";

// Opens or downloads a bill attached to an expense: checks expenses:view, then redirects
// to a 5-minute presigned S3 link.
export async function GET(_request: Request, { params }: RouteContext<"/api/expenses/attachments/[id]">) {
  try {
    await requirePermission("expenses:view");
    const { id } = await params;
    const url = await getExpenseAttachmentDownloadUrl(id);
    return NextResponse.redirect(url, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
