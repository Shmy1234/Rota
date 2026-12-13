import Link from "next/link";
import { Wordmark } from "../brand/Mark";
import { DemoButton } from "../home/DemoButton";
import { Sunrise } from "../scenery/Sunrise";
import { env } from "@/server/env";
import { AuthForm } from "./AuthForm";

export function AuthPage({ mode }: { mode: "sign-in" | "sign-up" }) {
  const providers = [env.github ? "github" : null, env.google ? "google" : null].filter(Boolean) as ("github" | "google")[];
  const signUp = mode === "sign-up";
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden lg:block" aria-hidden="true">
        <Sunrise still rise={0.7} className="absolute inset-0 h-full" />
      </div>
      <main id="main" className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" aria-label="Rota home" className="mb-10 inline-block rounded-md"><Wordmark /></Link>
          <h1 className="font-display text-3xl">{signUp ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-2 text-ink-2">{signUp ? "You get your own library with three sample runs to start from." : "Sign in to your library and copilot."}</p>
          <div className="mt-6 flex flex-col gap-2">
            <DemoButton label="Continue as guest" variant="secondary" />
            <p className="text-xs text-ink-2">The shared demo is read-only and resets every night.</p>
          </div>
          <div className="my-6 h-px bg-line" />
          <AuthForm mode={mode} providers={providers} turnstileKey={env.turnstile?.siteKey} />
          <p className="mt-6 text-sm text-ink-2">
            {signUp ? "Already have an account? " : "New here? "}
            <Link href={signUp ? "/sign-in" : "/sign-up"} className="font-medium text-accent underline underline-offset-4">{signUp ? "Sign in" : "Create an account"}</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
