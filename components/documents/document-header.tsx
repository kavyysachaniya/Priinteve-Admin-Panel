import { formatDate } from "@/lib/format";
import { BrandLogo } from "@/components/shared/brand-logo";
import { normalizeBrandColor, readableBrandColors } from "@/lib/branding";
import type { DocumentPreviewData } from "@/lib/types/document";

/** `leading` replaces the logo and company name, for an uploaded letterhead that already shows them. */
export function DocumentHeader({ doc, leading }: { doc: DocumentPreviewData; leading?: React.ReactNode }) {
  const color = normalizeBrandColor(doc.company.brandColor);
  // Documents always print on white, so only the light-theme colour applies.
  const accent = color ? readableBrandColors(color).light.color : "#e5e7eb";
  return (
    <div className="flex items-start justify-between gap-6 border-b-2 pb-6" style={{ borderColor: accent }}>
      {leading ?? (
        <div className="flex items-center gap-3">
          <BrandLogo src={doc.assets.logo} alt={doc.company.name} className="size-11" />
          <div>
            <p className="text-lg font-semibold tracking-tight text-gray-900">{doc.company.name}</p>
            {doc.company.tagline && <p className="text-xs text-gray-500">{doc.company.tagline}</p>}
          </div>
        </div>
      )}
      <div className="shrink-0 text-right">
        <p className="text-xl font-bold tracking-tight text-gray-900 uppercase" style={color ? { color: accent } : undefined}>{doc.kind}</p>
        <p className="mt-0.5 text-sm font-medium text-gray-600">{doc.number}</p>
        <div className="mt-2 space-y-0.5 text-xs text-gray-500">
          <p>{doc.dateLabel}: <span className="text-gray-700">{formatDate(doc.date)}</span></p>
          {doc.secondaryDateLabel && doc.secondaryDate && (
            <p>{doc.secondaryDateLabel}: <span className="text-gray-700">{formatDate(doc.secondaryDate)}</span></p>
          )}
          {/* The From block is hidden with a letterhead, and tax documents must still show this. */}
          {leading && doc.company.gstin && <p>GSTIN: <span className="text-gray-700">{doc.company.gstin}</span></p>}
        </div>
      </div>
    </div>
  );
}
