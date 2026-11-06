"use client";

import { useBranding } from "@/components/layout/branding-provider";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";
import { NAV_SECTIONS, CLIENT_NAV_SECTIONS, type NavSection } from "@/lib/nav-config";
import { ROLE_PERMISSIONS } from "@/lib/auth/permissions";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(href + "/");
}

export function SidebarNav({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const role = session?.user?.role;
  const { isPlatformOwner } = useBranding();

  // Filter sections and items based on role / permissions
  const sectionsToUse: NavSection[] = role === "CLIENT" ? CLIENT_NAV_SECTIONS : NAV_SECTIONS;
  const filteredSections = sectionsToUse
    .map((section: NavSection) => {
      const filteredItems = section.items.filter((item) => {
        if (item.platformOwnerOnly) return role === "ADMIN" && isPlatformOwner;
        if (!item.requiredPermission) return true;
        if (!role) return false; // Hide protected items if session is not loaded yet
        return ROLE_PERMISSIONS[role]?.includes(item.requiredPermission) ?? false;
      });
      return { ...section, items: filteredItems };
    })
    .filter((section) => section.items.length > 0);

  return (
    <nav className="flex flex-1 flex-col gap-4 overflow-y-auto no-scrollbar px-3 py-2">
      {filteredSections.map((section, i) => (
        <div key={section.label ?? `section-${i}`} className="flex flex-col gap-0.5">
          {section.label && !collapsed ? (
            <p className="px-2.5 pb-1.5 text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase select-none">
              {section.label}
            </p>
          ) : null}
          {section.items.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            const link = (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[0.84rem] transition-colors duration-150",
                  collapsed && "justify-center px-0 py-2",
                  active
                    ? "bg-background font-medium text-foreground shadow-xs ring-1 ring-sidebar-border dark:bg-sidebar-accent"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                )}
              >
                <Icon
                  className={cn(
                    "size-[18px] shrink-0 transition-colors",
                    active
                      ? "text-sidebar-primary"
                      : "text-muted-foreground group-hover:text-sidebar-accent-foreground"
                  )}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );

            if (collapsed) {
              return (
                <Tooltip key={item.href}>
                  <TooltipTrigger asChild>{link}</TooltipTrigger>
                  <TooltipContent side="right" className="font-medium">
                    {item.label}
                  </TooltipContent>
                </Tooltip>
              );
            }
            return link;
          })}
        </div>
      ))}
    </nav>
  );
}
