"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { AUTH_BUTTON, AuthHeading, PasswordInput } from "@/components/auth/auth-fields";
import { setPasswordWithTokenAction } from "@/lib/actions/account-tokens";

export function SetPasswordForm({ token, title, description }: { token: string; title: string; description?: string }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await setPasswordWithTokenAction({ token, password, confirmPassword });
      if (!result.success) {
        setError(result.message ?? "We couldn't set your password. Please try again.");
        return;
      }
      setDone(true);
    });
  }

  if (done) {
    return (
      <div className="flex flex-col gap-6">
        <AuthHeading title="Your password is set" description="You can now sign in with your email and new password." />
        <Button asChild size="lg" className={AUTH_BUTTON}>
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <AuthHeading title={title} description={description} />
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="password">New password</Label>
          <PasswordInput id="password" name="password" autoComplete="new-password" minLength={12} required aria-describedby="password-hint" value={password} onChange={(e) => setPassword(e.target.value)} />
          <p id="password-hint" className="text-caption text-muted-foreground">At least 12 characters.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" required enterKeyHint="done" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
        </div>
        {error && (
          <div className="rounded-lg border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
            {error}
          </div>
        )}
        <Button type="submit" size="lg" className={AUTH_BUTTON} disabled={pending}>
          {pending ? "Saving…" : "Set password"}
        </Button>
      </form>
    </div>
  );
}

export function LinkExpiredNotice() {
  return (
    <div className="flex flex-col gap-6">
      <AuthHeading title="This link has expired" description="It may have been used already. You can ask for a new one." />
      <Button asChild size="lg" variant="outline" className={AUTH_BUTTON}>
        <Link href="/forgot-password">Reset password</Link>
      </Button>
    </div>
  );
}
