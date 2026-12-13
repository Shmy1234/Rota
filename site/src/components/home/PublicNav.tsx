import Link from "next/link";
import { Wordmark } from "../brand/Mark";
import { ThemeToggle } from "../ui/ThemeToggle";

export function PublicNav() {
  return (
    <header className="relative z-10 mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
      <Link href="/" aria-label="Rota home" className="rounded-md"><Wordmark /></Link>
      <nav aria-label="Main" className="flex items-center gap-1">
        <ThemeToggle />
        <Link href="/sign-in" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium hover:bg-surface-2">Sign in</Link>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-ink-2 sm:flex-row sm:items-center sm:justify-between">
        <p>Rota by Sahil Regonda. Every schedule and sync scene here is simulated from a seeded cafe week.</p>
        <nav aria-label="Footer" className="flex gap-4">
          <Link className="underline-offset-4 hover:underline" href="/ai">AI</Link>
          <Link className="underline-offset-4 hover:underline" href="/privacy">Privacy</Link>
          <Link className="underline-offset-4 hover:underline" href="/terms">Terms</Link>
          <a className="underline-offset-4 hover:underline" href="https://github.com/Shmy1234/Rota">Source</a>
        </nav>
      </div>
    </footer>
  );
}
