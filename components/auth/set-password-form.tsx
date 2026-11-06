"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setPasswordWithTokenAction } from "@/lib/actions/account-tokens";

export function SetPasswordForm({ token, title }: { token: string; title: string }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await setPasswordWithTokenAction({ token, password, confirmPassword });
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      setDone(true);
    });
  }

  if (done) {
    return (
      <div className="w-full max-w-md rounded-xl border bg-card p-6 text-center">
        <h1 className="font-serif text-2xl leading-tight">Your password is set</h1>
        <Button asChild className="mt-4">
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="w-full max-w-md space-y-4 rounded-xl border bg-card p-6">
      <h1 className="font-serif text-2xl leading-tight">{title}</h1>
      <div className="space-y-2">
        <Label htmlFor="password">New password</Label>
        <Input id="password" type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirm password</Label>
        <Input id="confirmPassword" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Set password"}
      </Button>
    </form>
  );
}

export function LinkExpiredNotice() {
  return (
    <div className="w-full max-w-md rounded-xl border bg-card p-6 text-center">
      <h1 className="font-serif text-2xl leading-tight">This link has expired</h1>
      <p className="mt-2 text-sm text-muted-foreground">It may have been used already. You can ask for a new one.</p>
      <Button asChild variant="outline" className="mt-4">
        <Link href="/forgot-password">Reset password</Link>
      </Button>
    </div>
  );
}
