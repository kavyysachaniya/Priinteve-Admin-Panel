"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { removeBrandAssetAction, setLetterheadMarginsAction, uploadBrandAssetAction } from "@/lib/actions/branding";
import { LETTERHEAD_MARGIN_MAX_MM, type LetterheadKind } from "@/lib/branding";

const COPY: Record<LetterheadKind, { title: string; hint: string; updated: string; removed: string }> = {
  letterhead: {
    title: "Letterhead",
    hint: "Your full-page design, printed behind every page of quotations, invoices and orders. PNG, JPG or PDF, up to 25 MB. A4 works best.",
    updated: "Letterhead updated",
    removed: "Letterhead removed. Documents use the standard layout again.",
  },
  invoiceLetterhead: {
    title: "Invoice letterhead",
    hint: "Optional. A separate bill format for invoices only; quotations and orders keep the letterhead above. PNG, JPG or PDF, up to 25 MB.",
    updated: "Invoice letterhead updated",
    removed: "Invoice letterhead removed. Invoices use the main letterhead again.",
  },
};

export function LetterheadRow({ kind = "letterhead", url, topMm, bottomMm }: { kind?: LetterheadKind; url: string | null; topMm: number; bottomMm: number }) {
  const copy = COPY[kind];
  const router = useRouter();
  const [top, setTop] = useState(String(topMm));
  const [bottom, setBottom] = useState(String(bottomMm));
  const [pending, startTransition] = useTransition();

  const topValue = Number(top);
  const bottomValue = Number(bottom);
  const changed = topValue !== topMm || bottomValue !== bottomMm;

  function upload(file: File | undefined) {
    if (!file) return;
    startTransition(async () => {
      try {
        // Loaded only when needed: the PDF reader is large, and most visits to Settings don't use it.
        const { prepareLetterhead } = await import("@/lib/pdf/letterhead-file");
        const prepared = await prepareLetterhead(file);
        const formData = new FormData();
        formData.set("kind", kind);
        formData.set("file", prepared.file);
        const result = await uploadBrandAssetAction(formData);
        if (!result.success) {
          toast.error(result.message);
          return;
        }
        toast.success(copy.updated, prepared.notice ? { description: prepared.notice } : undefined);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "We couldn't use this file.");
      }
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await removeBrandAssetAction(kind);
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      toast.success(copy.removed);
      router.refresh();
    });
  }

  function saveMargins() {
    startTransition(async () => {
      const result = await setLetterheadMarginsAction({ kind, topMm: topValue, bottomMm: bottomValue });
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      toast.success("Margins saved");
      router.refresh();
    });
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-40 flex-1">
          <p className="text-sm font-medium">{copy.title}</p>
          <p className="text-xs text-muted-foreground">{copy.hint}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild type="button" size="sm" variant="outline" disabled={pending}>
            <label className="cursor-pointer">
              {pending ? "Saving…" : url ? "Replace" : "Upload"}
              <input
                type="file"
                accept="image/png,image/jpeg,application/pdf,.pdf"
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

      {url && (
        <div className="mt-4 flex flex-wrap items-start gap-5 border-t pt-4">
          <div className="relative aspect-[210/297] w-36 shrink-0 overflow-hidden rounded-sm border bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`Your ${copy.title.toLowerCase()}`} className="size-full object-contain" />
            {/* Shows where document content will sit, updating as the margins are typed. */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 border-y border-dashed border-primary bg-primary/10"
              style={{ top: `${(Math.max(0, topValue || 0) / 297) * 100}%`, bottom: `${(Math.max(0, bottomValue || 0) / 297) * 100}%` }}
            />
          </div>
          <div className="min-w-48 flex-1 space-y-3">
            <p className="text-xs text-muted-foreground">
              Document content goes in the shaded area, on every page. Move the margins until it clears your header and footer.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={`${kind}-top`}>Top margin (mm)</Label>
                <Input id={`${kind}-top`} type="number" inputMode="numeric" min={0} max={LETTERHEAD_MARGIN_MAX_MM} step={1} value={top} onChange={(e) => setTop(e.target.value)} className="w-28" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${kind}-bottom`}>Bottom margin (mm)</Label>
                <Input id={`${kind}-bottom`} type="number" inputMode="numeric" min={0} max={LETTERHEAD_MARGIN_MAX_MM} step={1} value={bottom} onChange={(e) => setBottom(e.target.value)} className="w-28" />
              </div>
              <Button type="button" size="sm" disabled={pending || !changed} onClick={saveMargins}>
                Save margins
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
