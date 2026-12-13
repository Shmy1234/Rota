"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Arrow, Button } from "../ui/Button";

export type PickerField = { name: string; label: string; options: { value: string; label: string }[] };

export function RunPicker({ fields, base, pattern, exists }: { fields: PickerField[]; base: string; pattern: string; exists: string[] }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(Object.fromEntries(fields.map((f) => [f.name, f.options[0].value])));
  const id = fields.reduce((acc, f) => acc.replace(`{${f.name}}`, values[f.name]), pattern);
  const available = exists.includes(id);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (available) router.push(`${base}/${id}`); }}
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:flex-wrap sm:items-end">
      {fields.map((field) => (
        <label key={field.name} className="text-sm font-medium">{field.label}
          <select value={values[field.name]} onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
            className="mt-1 block min-h-11 w-full rounded-lg border border-line-strong bg-surface px-2 sm:w-56">
            {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      ))}
      <Button type="submit" variant="primary" disabled={!available} icon={<Arrow />}>New run</Button>
      <p className="basis-full text-xs text-ink-2">Runs are pre-computed by the real solver and ledger, so a new run opens the matching result instantly.</p>
    </form>
  );
}
