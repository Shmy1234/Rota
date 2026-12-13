"use client";

import { useEffect, useTransition } from "react";
import type { Undo } from "./types";

export function Toast({ toast, onClose, onUndone }: { toast: Undo | { message: string } | null; onClose: () => void; onUndone: () => void }) {
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onClose, 8000);
    return () => clearTimeout(timer);
  }, [toast, onClose]);
  return (
    <div role="status" aria-live="polite" className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 md:bottom-6">
      {toast ? (
        <div className="flex items-center gap-4 rounded-lg bg-ink px-4 py-3 text-sm text-bg shadow-lg">
          <span>{toast.message}</span>
          {"undo" in toast ? (
            <button type="button" disabled={pending} className="min-h-9 rounded px-2 font-semibold underline underline-offset-4"
              onClick={() => start(async () => { await toast.undo(); onClose(); onUndone(); })}>Undo</button>
          ) : null}
          <button type="button" onClick={onClose} aria-label="Dismiss" className="min-h-9 px-1">&times;</button>
        </div>
      ) : null}
    </div>
  );
}
