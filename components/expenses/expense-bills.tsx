"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, ImageIcon, Paperclip, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DeleteRowButton } from "@/components/shared/row-actions";
import {
  confirmExpenseAttachmentAction,
  deleteExpenseAttachmentAction,
  requestExpenseAttachmentUploadAction,
} from "@/lib/actions/attachments";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES } from "@/lib/validations/attachments";
import { formatDate } from "@/lib/format";

export interface ExpenseBillView {
  id: string;
  fileName: string;
  fileSize: number | null;
  mimeType: string | null;
  createdAt: string;
}

function formatSize(bytes: number | null) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function RemoveBillItem({ attachmentId, fileName }: { attachmentId: string; fileName: string }) {
  return (
    <ConfirmDialog
      trigger={<DeleteRowButton label="Remove bill" />}
      title="Remove this bill?"
      description={`"${fileName}" will be removed from the expense.`}
      confirmLabel="Remove"
      onConfirm={() => deleteExpenseAttachmentAction(attachmentId)}
    />
  );
}

/** Vendor bills and receipts kept with an expense. */
export function ExpenseBills({
  expenseId,
  bills,
  canEdit,
  storageConfigured,
}: {
  expenseId: string;
  bills: ExpenseBillView[];
  canEdit: boolean;
  storageConfigured: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);

  async function uploadOne(file: File): Promise<boolean> {
    if (file.size > ATTACHMENT_MAX_BYTES) {
      toast.error(`${file.name}: files must be 25 MB or smaller.`);
      return false;
    }
    const ticket = await requestExpenseAttachmentUploadAction({ expenseId, fileName: file.name, mimeType: file.type, size: file.size });
    if (!ticket.success) {
      toast.error(`${file.name}: ${ticket.message}`);
      return false;
    }
    try {
      const res = await fetch(ticket.uploadUrl, { method: "PUT", headers: { "Content-Type": ticket.contentType }, body: file });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      toast.error(`${file.name}: upload to storage failed. Check the bucket's CORS settings allow this site.`);
      return false;
    }
    const confirmed = await confirmExpenseAttachmentAction({ expenseId, key: ticket.key, fileName: file.name });
    if (!confirmed.success) {
      toast.error(`${file.name}: ${confirmed.message}`);
      return false;
    }
    return true;
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    let added = 0;
    for (const file of Array.from(files)) {
      setUploading(file.name);
      if (await uploadOne(file)) added++;
    }
    setUploading(null);
    if (input.current) input.current.value = "";
    if (added) {
      toast.success(added === 1 ? "Bill attached" : `${added} bills attached`);
      router.refresh();
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
          <Paperclip className="size-3.5" /> Bills &amp; receipts
        </CardTitle>
        {canEdit && storageConfigured && (
          <>
            <input
              ref={input}
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT}
              className="hidden"
              onChange={(e) => onFiles(e.target.files)}
            />
            <Button size="sm" variant="outline" disabled={uploading !== null} onClick={() => input.current?.click()}>
              <Upload className="mr-1 size-3.5" />
              {uploading ? `Uploading ${uploading}…` : "Upload bill"}
            </Button>
          </>
        )}
      </CardHeader>
      <CardContent className="space-y-2 text-xs">
        {bills.length === 0 ? (
          <p className="italic text-muted-foreground">
            {storageConfigured ? "No bills yet. Upload the vendor's bill or receipt: PDF or image, up to 25 MB." : "File storage isn't configured on the server yet."}
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {bills.map((file) => (
              <li key={file.id} className="flex items-center gap-2 px-3 py-2">
                {file.mimeType?.startsWith("image/") ? (
                  <ImageIcon className="size-4 text-muted-foreground" />
                ) : (
                  <FileText className="size-4 text-muted-foreground" />
                )}
                <a
                  href={`/api/expenses/attachments/${file.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate font-medium text-primary hover:underline"
                >
                  {file.fileName}
                </a>
                <span className="shrink-0 text-muted-foreground">
                  {formatSize(file.fileSize)} · {formatDate(file.createdAt)}
                </span>
                {canEdit && <RemoveBillItem attachmentId={file.id} fileName={file.fileName} />}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
