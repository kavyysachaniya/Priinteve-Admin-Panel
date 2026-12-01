"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormSection } from "@/components/shared/field";
import { removeBrandAssetAction, setBrandColorAction, uploadBrandAssetAction } from "@/lib/actions/branding";
import { LetterheadRow } from "@/components/settings/letterhead-form";
import { BRAND_ASSET_KINDS, BRAND_ASSET_LABELS, BRAND_ASSET_MAX_BYTES, type BrandAssetKind, type LetterheadKind } from "@/lib/branding";
import type { BrandAssetUrls } from "@/lib/services/branding";

const HINTS: Record<Exclude<BrandAssetKind, LetterheadKind>, string> = {
  logo: "Shown in the app, on the login page and on documents.",
  favicon: "Shown on the browser tab. A small square image works best.",
  signature: "Printed above your name on quotations, invoices and orders.",
  stamp: "Printed beside the signature. A transparent PNG works best.",
};

function AssetRow({ kind, url }: { kind: Exclude<BrandAssetKind, LetterheadKind>; url: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > BRAND_ASSET_MAX_BYTES) {
      toast.error("Images must be 2 MB or smaller.");
      return;
    }
    const formData = new FormData();
    formData.set("kind", kind);
    formData.set("file", file);
    startTransition(async () => {
      const result = await uploadBrandAssetAction(formData);
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      toast.success(`${BRAND_ASSET_LABELS[kind]} updated`);
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await removeBrandAssetAction(kind);
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border p-3">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/30">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={BRAND_ASSET_LABELS[kind]} className="size-full object-contain" />
        ) : (
          <span className="text-[10px] text-muted-foreground">None</span>
        )}
      </div>
      <div className="min-w-40 flex-1">
        <p className="text-sm font-medium">{BRAND_ASSET_LABELS[kind]}</p>
        <p className="text-xs text-muted-foreground">{HINTS[kind]}</p>
      </div>
      <div className="flex items-center gap-2">
        <Button asChild type="button" size="sm" variant="outline" disabled={pending}>
          <label className="cursor-pointer">
            {pending ? "Saving…" : url ? "Replace" : "Upload"}
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              disabled={pending}
              onChange={(e) => {
                upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </Button>
        {url && (
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={remove}>
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}

export function BrandingForm({
  assets,
  brandColor,
  letterheadTopMm,
  letterheadBottomMm,
  invoiceLetterheadTopMm,
  invoiceLetterheadBottomMm,
}: {
  assets: BrandAssetUrls;
  brandColor: string | null;
  letterheadTopMm: number;
  letterheadBottomMm: number;
  invoiceLetterheadTopMm: number;
  invoiceLetterheadBottomMm: number;
}) {
  const router = useRouter();
  const [color, setColor] = useState(brandColor ?? "");
  const [pending, startTransition] = useTransition();

  function save(next: string) {
    startTransition(async () => {
      const result = await setBrandColorAction(next);
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      setColor(next);
      toast.success(next ? "Main colour updated" : "Main colour reset");
      router.refresh();
    });
  }

  return (
    <FormSection title="Branding" description="Your name, logo and colour appear across the app, the login page, your clients' view and your documents. PNG or JPG, up to 2 MB, unless stated.">
      <div className="space-y-3 sm:col-span-2">
        {BRAND_ASSET_KINDS.map((kind) =>
          kind === "letterhead" || kind === "invoiceLetterhead" ? null : <AssetRow key={kind} kind={kind} url={assets[kind]} />,
        )}
        <LetterheadRow url={assets.letterhead} topMm={letterheadTopMm} bottomMm={letterheadBottomMm} />
        <LetterheadRow kind="invoiceLetterhead" url={assets.invoiceLetterhead} topMm={invoiceLetterheadTopMm} bottomMm={invoiceLetterheadBottomMm} />
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
          <div className="min-w-40 flex-1">
            <p className="text-sm font-medium">Main colour</p>
            <p className="text-xs text-muted-foreground">Used for buttons, links and document headings. It&apos;s adjusted if needed so text stays readable.</p>
          </div>
          <input
            type="color"
            aria-label="Pick main colour"
            value={color || "#2563eb"}
            onChange={(e) => setColor(e.target.value)}
            className="size-9 cursor-pointer rounded border bg-transparent"
          />
          <Input aria-label="Main colour code" value={color} placeholder="#2563eb" onChange={(e) => setColor(e.target.value)} className="w-28" />
          <Button type="button" size="sm" disabled={pending} onClick={() => save(color)}>
            Save colour
          </Button>
          {brandColor && (
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => save("")}>
              Reset
            </Button>
          )}
        </div>
      </div>
    </FormSection>
  );
}
