"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { Menu, Search, Plus, Settings, LogOut, ChevronDown, UserRound } from "lucide-react";
import { NAV_SECTIONS, QUICK_ACTIONS } from "@/lib/nav-config";
import { ROLE_PERMISSIONS } from "@/lib/auth/permissions";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { LogoMark } from "@/components/layout/logo-mark";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { NotificationBell } from "@/components/layout/notification-bell";
import { CommandBar } from "@/components/layout/command-bar";

function currentSectionLabel(pathname: string): string {
  if (pathname.startsWith("/account")) return "My account";
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      if (item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href)) {
        return item.label;
      }
    }
  }
  return "Home";
}

function getInitials(name?: string | null): string {
  if (!name) return "US";
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function Topbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const title = currentSectionLabel(pathname);
  const { data: session } = useSession();

  const user = session?.user;
  const role = user?.role;
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (!role || role === "CLIENT") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [role]);

  // Filter quick actions based on permissions
  const filteredQuickActions = QUICK_ACTIONS.filter((action) => {
    if (!action.requiredPermission) return true;
    if (!role) return false;
    return ROLE_PERMISSIONS[role]?.includes(action.requiredPermission) ?? false;
  });

  return (
    <header className="sticky top-0 z-30 flex h-15 shrink-0 items-center gap-3 border-b bg-background/90 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:px-6 lg:px-8">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={() => setMobileOpen(true)}
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </Button>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[260px] border-0 bg-sidebar p-0 text-sidebar-foreground [&_svg]:shrink-0">
          <SheetHeader className="h-16 flex-row items-center px-5">
            <SheetTitle asChild>
              <LogoMark />
            </SheetTitle>
          </SheetHeader>
          <SidebarNav onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <h1 className="text-sm font-medium">{title}</h1>

      {role && role !== "CLIENT" && (
        <>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="ml-2 hidden h-10 max-w-sm flex-1 items-center gap-3 rounded-lg border bg-muted px-3 text-left text-sm text-muted-foreground transition-colors duration-150 outline-none hover:border-input focus-visible:ring-3 focus-visible:ring-ring/25 md:flex"
          >
            <Search className="size-4 shrink-0" />
            <span className="flex-1 truncate">Search customers, invoices, projects…</span>
            <kbd className="rounded border bg-background px-1.5 py-0.5 font-mono text-[10px]">Ctrl K</kbd>
          </button>
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setSearchOpen(true)} aria-label="Search">
            <Search className="size-5" />
          </Button>
          <CommandBar open={searchOpen} onOpenChange={setSearchOpen} />
        </>
      )}

      <div className="ml-auto flex items-center gap-2">
        {filteredQuickActions.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="gap-1.5">
                <Plus className="size-4" />
                <span className="hidden sm:inline">New</span>
                <ChevronDown className="size-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {filteredQuickActions.map((action) => (
                <DropdownMenuItem key={action.href} asChild>
                  <Link href={action.href}>{action.label}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <ThemeToggle />

        <NotificationBell />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="ml-1 flex items-center gap-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Avatar className="size-8">
                <AvatarFallback className="bg-secondary text-xs font-semibold text-foreground">
                  {getInitials(user?.name)}
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <p className="text-sm font-medium">{user?.name || "Loading…"}</p>
              <p className="text-xs text-muted-foreground">{user?.email || ""}</p>
              {role && (
                <p className="text-[10px] font-semibold uppercase text-primary mt-1">
                  {role}
                </p>
              )}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/account">
                <UserRound className="size-4" /> My account
              </Link>
            </DropdownMenuItem>
            {role && ROLE_PERMISSIONS[role]?.includes("settings:view") && (
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <Settings className="size-4" /> Settings
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => signOut({ redirectTo: "/login" })}
            >
              <LogOut className="size-4" /> Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
