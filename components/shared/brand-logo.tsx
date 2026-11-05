import { cn } from "@/lib/utils";

/**
 * Plain <img> (not next/image) so PDF export always captures a loaded, fixed-size image.
 * With no logo uploaded, shows the company's first letter in its main colour.
 */
export function BrandLogo({
  src,
  alt = "Logo",
  className,
}: {
  src?: string | null;
  alt?: string;
  className?: string;
}) {
  if (!src) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={cn("inline-flex shrink-0 items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground", className)}
      >
        {alt.trim().charAt(0).toUpperCase() || "?"}
      </span>
    );
  }
  return (
    <span className={cn("relative inline-block shrink-0 overflow-hidden rounded-md", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={64} height={64} className="size-full object-contain" />
    </span>
  );
}
