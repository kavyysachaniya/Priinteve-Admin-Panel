"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AUTH_BUTTON, AUTH_INPUT, AuthHeading } from "@/components/auth/auth-fields";
import { requestPasswordResetAction } from "@/lib/actions/account-tokens";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await requestPasswordResetAction({ email });
      setMessage(result.message ?? null);
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <AuthHeading title="Reset your password" description="Enter your email and we'll send you a link to choose a new one." />
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">Email address</Label>
          <Input id="email" type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="send" autoComplete="email" placeholder="you@company.com" required className={AUTH_INPUT} value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {message && (
          <p className="rounded-lg border bg-muted px-4 py-3 text-sm" role="status">
            {message}
          </p>
        )}
        <Button type="submit" size="lg" className={AUTH_BUTTON} disabled={pending}>
          {pending ? "Sending…" : "Send reset link"}
        </Button>
      </form>
      <Link href="/login" className="inline-flex min-h-11 items-center gap-1 self-center text-sm font-medium text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Back to sign in
      </Link>
    </div>
  );
}
