"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    <form onSubmit={submit} className="w-full max-w-md space-y-4 rounded-xl border bg-card p-6">
      <h1 className="font-serif text-2xl leading-tight">Reset your password</h1>
      <div className="space-y-2">
        <Label htmlFor="email">Email address</Label>
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {message && <p className="text-sm text-muted-foreground" role="status">{message}</p>}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </Button>
      <p className="text-center text-xs">
        <Link href="/login" className="text-primary hover:underline">Back to sign in</Link>
      </p>
    </form>
  );
}
