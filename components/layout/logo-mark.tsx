"use client";

import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/shared/brand-logo";
import { useBranding } from "@/components/layout/branding-provider";

export function LogoMark({
  collapsed = false,
  className,
}: {
  collapsed?: boolean;
  className?: string;
}) {
  const { name, logoUrl } = useBranding();
  return (
    <div className={cn("flex items-center gap-2.5 overflow-hidden", className)}>
      <BrandLogo src={logoUrl} alt={name} className="size-8" />
      {!collapsed && (
        <span className="truncate text-[15px] font-semibold tracking-tight text-sidebar-foreground">
          {name}
        </span>
      )}
    </div>
  );
}
