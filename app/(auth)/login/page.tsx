"use client";

import { useState, useSyncExternalStore, useTransition, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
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
  const [showPassword, setShowPassword] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [authError, setAuthError] = useState<string | null>(null);
  const hydrated = useSyncExternalStore(subscribeToNothing, () => true, () => false);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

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
          placeholder="you@company.com"
          autoComplete="email"
          autoFocus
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
        <div className="relative">
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            placeholder="••••••••"
            autoComplete="current-password"
            className="pr-10"
            {...form.register("password")}
            aria-invalid={!!form.formState.errors.password}
          />
          <button
            type="button"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            onClick={() => setShowPassword((v) => !v)}
            tabIndex={-1}
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {form.formState.errors.password && (
          <p className="text-sm text-destructive">{form.formState.errors.password.message}</p>
        )}
      </div>

      {/* Auth Error */}
      {authError && (
        <div className="rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive" role="alert">
          {authError}
        </div>
      )}

      {/* Submit */}
      <Button type="submit" size="lg" className="w-full" disabled={isPending || !hydrated}>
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
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-sm font-medium text-primary">Welcome back to {name}</p>
        <h1 className="mt-1 text-page-title">Sign in</h1>
        <p className="mt-2 text-sm text-muted-foreground">Use the email your administrator invited.</p>
      </div>

      <Suspense fallback={
        <div className="space-y-4">
          <div className="h-9 bg-muted animate-pulse rounded-lg" />
          <div className="h-9 bg-muted animate-pulse rounded-lg" />
          <div className="h-10 bg-primary/20 animate-pulse rounded-lg" />
        </div>
      }>
        <LoginForm />
      </Suspense>

      <div className="flex flex-col gap-1 border-t pt-6 text-sm text-muted-foreground">
        <Link href="/forgot-password" className="w-fit font-medium text-primary hover:underline">Forgot your password?</Link>
        <span>No account? Ask your administrator for an invite.</span>
      </div>
    </div>
  );
}
