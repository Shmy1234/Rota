"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { saveRun } from "@/server/library/actions";
import { Button } from "../ui/Button";

export function SaveRun({ runId, title, isGuest }: { runId: string; title: string; isGuest: boolean }) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  if (isGuest) {
    return <Link href="/sign-up" className="inline-flex min-h-11 items-center rounded-lg border border-line-strong px-4 text-sm font-medium hover:bg-surface-2">Duplicate to my workspace</Link>;
  }
  const save = () => start(async () => {
    const result = await saveRun(runId, title);
    setMessage(result.ok ? "Saved to your library." : result.message);
  });
  return (
    <div className="flex items-center gap-3">
      <Button onClick={save} disabled={pending}>Save to library</Button>
      <p role="status" className="text-sm text-ink-2">{message}</p>
    </div>
  );
}
