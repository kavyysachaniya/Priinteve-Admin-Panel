"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Plus, Search } from "lucide-react";
import { NAV_SECTIONS, QUICK_ACTIONS } from "@/lib/nav-config";
import { ROLE_PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import { useBranding } from "@/components/layout/branding-provider";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { SearchGroup } from "@/lib/validations/search";

/** Search and quick actions behind Ctrl+K. Records come from /api/search, which checks permissions. */
export function CommandBar({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const { data: session } = useSession();
  const { isPlatformOwner } = useBranding();
  const role = session?.user?.role;
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [loading, setLoading] = useState(false);

  const can = (permission?: Permission) =>
    !permission || (role ? ROLE_PERMISSIONS[role]?.includes(permission) ?? false : false);

  const pages = useMemo(
    () =>
      NAV_SECTIONS.flatMap((s) => s.items).filter((item) =>
        item.platformOwnerOnly ? role === "ADMIN" && isPlatformOwner : can(item.requiredPermission)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [role, isPlatformOwner]
  );
  const actions = useMemo(
    () => QUICK_ACTIONS.filter((a) => can(a.requiredPermission)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [role]
  );

  const term = query.trim().toLowerCase();
  const matches = (label: string) => !term || label.toLowerCase().includes(term);

  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal });
        if (res.ok) setGroups(((await res.json()) as { groups: SearchGroup[] }).groups);
      } catch {
        // Aborted by the next keystroke, or offline; the page and action lists still work.
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [term]);

  const go = (href: string) => {
    onOpenChange(false);
    setQuery("");
    setGroups([]);
    router.push(href);
  };

  const visiblePages = pages.filter((p) => matches(p.label)).slice(0, term ? 6 : 8);
  const visibleActions = actions.filter((a) => matches(a.label));
  const records = term.length >= 2 ? groups : [];

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setQuery("");
          setGroups([]);
        }
      }}
      title="Search"
      description="Search records, go to a page, or start something new."
      className="sm:max-w-xl"
    >
      <Command shouldFilter={false}>
        <CommandInput value={query} onValueChange={setQuery} placeholder="Search customers, invoices, projects…" />
        <CommandList className="max-h-[60vh]">
          <CommandEmpty>{loading ? "Searching…" : "Nothing found."}</CommandEmpty>
          {records.map((group) => (
            <CommandGroup key={group.label} heading={group.label}>
              {group.results.map((r) => (
                <CommandItem key={r.href} value={r.href} onSelect={() => go(r.href)}>
                  <Search className="text-muted-foreground" />
                  <span className="truncate font-medium">{r.title}</span>
                  {r.subtitle && <span className="ml-auto truncate text-xs text-muted-foreground">{r.subtitle}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          {visibleActions.length > 0 && (
            <CommandGroup heading="Create">
              {visibleActions.map((a) => (
                <CommandItem key={a.href} value={`action:${a.href}`} onSelect={() => go(a.href)}>
                  <Plus className="text-primary" />
                  {a.label}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {visiblePages.length > 0 && (
            <CommandGroup heading="Go to">
              {visiblePages.map((p) => {
                const Icon = p.icon;
                return (
                  <CommandItem key={p.href} value={`page:${p.href}`} onSelect={() => go(p.href)}>
                    <Icon className="text-muted-foreground" />
                    {p.label}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
