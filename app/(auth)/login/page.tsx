"use client";

import { useEffect, useState, useSyncExternalStore, useTransition, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { AUTH_BUTTON, AUTH_INPUT, AuthHeading, PasswordInput } from "@/components/auth/auth-fields";
import { useBranding } from "@/components/layout/branding-provider";
import { safeCallbackUrl } from "@/lib/auth/safe-redirect";

const loginSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});
type LoginValues = z.infer<typeof loginSchema>;

const subscribeToNothing = () => () => {};

function LoginForm() {
  const searchParams = useSearchParams();
  const callbackUrl = safeCallbackUrl(searchParams.get("callbackUrl"));
  const [isPending, startTransition] = useTransition();
  const [authError, setAuthError] = useState<string | null>(null);
  const hydrated = useSyncExternalStore(subscribeToNothing, () => true, () => false);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  // Large screens only: on a phone this would open the keyboard over the page straight away.
  useEffect(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) form.setFocus("email");
  }, [form]);

  async function onSubmit(values: LoginValues) {
    setAuthError(null);
    startTransition(async () => {
      const result = await signIn("credentials", {
        email: values.email.toLowerCase().trim(),
        password: values.password,
        redirect: false,
      });

      if (result?.error) {
        setAuthError("Invalid email or password. Please try again.");
        form.setValue("password", "");
        return;
      }

      // Successful login — navigate to destination
      toast.success("Welcome back!");
      window.location.href = callbackUrl;
    });
  }

  return (
    // method="post": if this is submitted before the page's script loads, the browser must never
    // put the password in the address, where history and server logs would keep it.
    <form method="post" onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
      {/* Email */}
      <div className="space-y-2">
        <Label htmlFor="email">Email address</Label>
        <Input
          id="email"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          placeholder="you@company.com"
          autoComplete="email"
          className={AUTH_INPUT}
          {...form.register("email")}
          aria-invalid={!!form.formState.errors.email}
        />
        {form.formState.errors.email && (
          <p className="text-sm text-destructive">{form.formState.errors.email.message}</p>
        )}
      </div>

      {/* Password */}
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <PasswordInput
          id="password"
          autoComplete="current-password"
          enterKeyHint="go"
          {...form.register("password")}
          aria-invalid={!!form.formState.errors.password}
        />
        {form.formState.errors.password && (
          <p className="text-sm text-destructive">{form.formState.errors.password.message}</p>
        )}
        <div className="flex justify-end">
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-medium text-foreground underline-offset-4 hover:underline lg:min-h-0">
            Forgot your password?
          </Link>
        </div>
      </div>

      {/* Auth Error */}
      {authError && (
        <div className="rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive" role="alert">
          {authError}
        </div>
      )}

      {/* Submit */}
      <Button type="submit" size="lg" className={AUTH_BUTTON} disabled={isPending || !hydrated}>
        {isPending ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            Signing in…
          </>
        ) : (
          "Sign in"
        )}
      </Button>
    </form>
  );
}

export default function LoginPage() {
  const { name } = useBranding();
  return (
    <div className="flex flex-col gap-6">
      <AuthHeading title="Sign in" description={`Welcome back to ${name}.`} />

      <Suspense fallback={
        <div className="space-y-4">
          <div className="h-12 animate-pulse rounded-lg bg-muted lg:h-10" />
          <div className="h-12 animate-pulse rounded-lg bg-muted lg:h-10" />
          <div className="h-12 animate-pulse rounded-lg bg-primary/20 lg:h-10" />
        </div>
      }>
        <LoginForm />
      </Suspense>

      <p className="text-center text-sm text-muted-foreground">New here? Ask your administrator for an invite.</p>
    </div>
  );
}
