"use client";

import Script from "next/script";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/server/auth/client";
import { Arrow, Button } from "../ui/Button";

type Mode = "sign-in" | "sign-up";
type Props = { mode: Mode; providers: ("github" | "google")[]; turnstileKey?: string };

declare global {
  interface Window { turnstile?: { getResponse: () => string | undefined; reset: () => void } }
}

const field = "mt-1 block min-h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-ink";

function captchaHeaders(): Record<string, string> {
  const token = window.turnstile?.getResponse();
  return token ? { "x-captcha-response": token } : {};
}

export function AuthForm({ mode, providers, turnstileKey }: Props) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (form: FormData) => {
    setBusy(true);
    setError("");
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const fetchOptions = { headers: captchaHeaders() };
    const result = mode === "sign-up"
      ? await authClient.signUp.email({ email, password, name: String(form.get("name")), fetchOptions })
      : await authClient.signIn.email({ email, password, fetchOptions });
    setBusy(false);
    window.turnstile?.reset();
    if (result.error) return setError(result.error.message ?? "That did not work. Check your details and try again.");
    router.push("/app");
    router.refresh();
  };
  return (
    <form action={submit} className="flex flex-col gap-4" aria-describedby={error ? "auth-error" : undefined}>
      {mode === "sign-up" ? (
        <label className="text-sm font-medium">Name<input name="name" required autoComplete="name" className={field} /></label>
      ) : null}
      <label className="text-sm font-medium">Email<input name="email" type="email" required autoComplete="email" className={field} /></label>
      <label className="text-sm font-medium">Password
        <input name="password" type="password" required minLength={10} autoComplete={mode === "sign-up" ? "new-password" : "current-password"} className={field} />
        {mode === "sign-up" ? <span className="mt-1 block text-xs text-ink-2">At least 10 characters.</span> : null}
      </label>
      {turnstileKey ? (
        <>
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" />
          <div className="cf-turnstile" data-sitekey={turnstileKey} />
        </>
      ) : null}
      {error ? <p id="auth-error" role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p> : null}
      <Button type="submit" variant="primary" disabled={busy} icon={<Arrow />}>{mode === "sign-up" ? "Create account" : "Sign in"}</Button>
      {providers.map((provider) => (
        <Button key={provider} type="button" onClick={() => authClient.signIn.social({ provider, callbackURL: "/app" })}>
          Continue with {provider === "github" ? "GitHub" : "Google"}
        </Button>
      ))}
    </form>
  );
}
