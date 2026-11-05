import type { DocumentPreviewData } from "@/lib/types/document";

/** Signature and stamp, above the footer. Shows only what the company has uploaded. */
export function DocumentSignature({ doc }: { doc: DocumentPreviewData }) {
  const { signature, stamp } = doc.assets;
  if (!signature && !stamp) return null;
  return (
    <div className="prevent-break mt-6 flex items-end justify-end gap-6">
      {stamp && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={stamp} alt="Company stamp" className="h-20 w-20 object-contain" />
      )}
      <div className="text-center">
        {signature && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={signature} alt="Authorised signature" className="mx-auto h-14 max-w-44 object-contain" />
        )}
        <p className="mt-1 border-t border-gray-300 pt-1 text-[11px] text-gray-500">For {doc.company.name}</p>
      </div>
    </div>
  );
}
