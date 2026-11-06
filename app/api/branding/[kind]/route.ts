import { NextResponse } from "next/server";
import { requireAuth, AuthorizationError } from "@/lib/auth/session";
import { toApiErrorResponse } from "@/lib/auth/api";
import { getBrandAsset } from "@/lib/services/branding";
import { BRAND_ASSET_KINDS, PUBLIC_BRAND_ASSETS, type BrandAssetKind } from "@/lib/branding";

export const dynamic = "force-dynamic";

// This path is public in proxy.ts because the login page needs the logo. Signature, stamp and letterhead
// are checked here: they can be copied onto forged documents, so only staff can fetch them.
export async function GET(_request: Request, { params }: { params: Promise<{ kind: string }> }) {
  try {
    const { kind } = await params;
    if (!BRAND_ASSET_KINDS.includes(kind as BrandAssetKind)) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const isPublic = PUBLIC_BRAND_ASSETS.includes(kind as BrandAssetKind);
    if (!isPublic) {
      const user = await requireAuth();
      if (user.role === "CLIENT") throw new AuthorizationError();
    }

    const asset = await getBrandAsset(kind as BrandAssetKind);
    if (!asset) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return new NextResponse(new Uint8Array(asset.data), {
      headers: {
        "Content-Type": asset.mimeType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": isPublic ? "public, max-age=300" : "private, max-age=300",
      },
    });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
