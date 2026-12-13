"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/server/auth/client";
import { setTheme } from "../ui/ThemeToggle";

export function ThemeChoice() {
  return (
    <div role="group" aria-label="Theme" className="flex gap-2">
      {(["system", "light", "dark"] as const).map((t) => (
        <button key={t} type="button" onClick={() => setTheme(t)} className="min-h-10 rounded-lg border border-line-strong px-3 text-sm capitalize hover:bg-surface-2">{t}</button>
      ))}
    </div>
  );
}

export function LinkProvider({ provider }: { provider: "github" | "google" }) {
  return (
    <button type="button" onClick={() => authClient.linkSocial({ provider, callbackURL: "/app/settings" })} className="min-h-10 rounded-lg border border-line-strong px-3 text-sm hover:bg-surface-2">
      Link {provider === "github" ? "GitHub" : "Google"}
    </button>
  );
}

export function SignOut() {
  const router = useRouter();
  return (
    <button type="button" onClick={async () => { await authClient.signOut(); router.push("/"); router.refresh(); }} className="min-h-10 rounded-lg border border-line-strong px-3 text-sm hover:bg-surface-2">
      Sign out
    </button>
  );
}
