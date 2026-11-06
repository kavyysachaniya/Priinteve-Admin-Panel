"use client";

import { useBranding } from "@/components/layout/branding-provider";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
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
  const [opened, setOpened] = useState<Record<string, boolean>>({});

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

  // The area you're in stays open. You can open or close any other.
  const isOpen = (section: NavSection) =>
    !section.label || (opened[section.label] ?? section.items.some((item) => isActive(pathname, item.href)));

  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-2">
      {filteredSections.map((section, i) => (
        <div key={section.label ?? `section-${i}`} className="flex flex-col gap-0.5">
          {section.label && !collapsed ? (
            <button
              type="button"
              aria-expanded={isOpen(section)}
              onClick={() => setOpened((o) => ({ ...o, [section.label as string]: !isOpen(section) }))}
              className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[0.8125rem] font-medium text-foreground transition-colors hover:bg-sidebar-accent"
            >
              {section.label}
              <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", !isOpen(section) && "-rotate-90")} aria-hidden="true" />
            </button>
          ) : null}
          {(collapsed || isOpen(section)) && section.items.map((item) => {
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
                    ? "bg-sidebar-accent font-medium text-foreground dark:bg-sidebar-accent"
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
