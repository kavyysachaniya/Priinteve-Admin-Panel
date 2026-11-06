"use client";

import { useBranding } from "@/components/layout/branding-provider";
import { BrandLogo } from "@/components/shared/brand-logo";

/**
 * The frame for sign-in, password reset and invites. It shows only the company's own name, logo
 * and tagline, so it suits any company. The panel is ink rather than the company's colour: the
 * colour belongs on the one action that matters here. On phones the panel becomes a short band
 * above the form, with the form starting high enough to stay in view when the keyboard opens.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const { name, tagline, logoUrl } = useBranding();

  return (
    <div className="flex min-h-dvh w-full flex-col bg-background lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative flex flex-col gap-6 overflow-hidden bg-ink px-6 py-6 text-ink-foreground lg:justify-between lg:gap-0 lg:p-12">
        <svg viewBox="0 0 600 600" fill="none" stroke="currentColor" aria-hidden="true" className="pointer-events-none absolute -top-40 -right-40 size-80 text-ink-foreground/10 lg:-top-56 lg:-right-56 lg:size-[42rem]">
          {[100, 160, 220, 280].map((r) => (
            <circle key={r} cx="300" cy="300" r={r} />
          ))}
        </svg>

        <div className="relative flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white p-1 lg:size-12 lg:rounded-xl lg:p-1.5">
            <BrandLogo src={logoUrl} alt={name} className="size-full rounded-md text-base lg:rounded-lg lg:text-lg" />
          </span>
          <span className="min-w-0 truncate text-base font-semibold">{name}</span>
        </div>

        <div className="relative max-w-md [@media(max-height:640px)_and_(max-width:1023px)]:hidden">
          <p className="text-xl leading-snug font-semibold tracking-[-0.02em] text-balance lg:text-[2.5rem] lg:leading-[1.1] lg:tracking-[-0.03em]">
            {tagline || "Your customers, work and money in one place."}
          </p>
          <p className="mt-5 hidden text-sm text-ink-foreground/60 lg:block">Customers · Tasks · Invoices · Accounts</p>
        </div>
      </aside>

      <main className="flex flex-1 justify-center px-6 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] lg:items-center lg:py-12">
        <div className="w-full max-w-[380px]">{children}</div>
      </main>
    </div>
  );
}
