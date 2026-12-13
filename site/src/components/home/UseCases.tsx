"use client";

import Image from "next/image";
import { useRef } from "react";
import type { UseCase } from "@/server/runs/useCases";
import { DemoButton } from "./DemoButton";

export function UseCases({ cases }: { cases: UseCase[] }) {
  const track = useRef<HTMLOListElement>(null);
  const scroll = (direction: 1 | -1) => {
    const node = track.current;
    if (node) node.scrollBy({ left: direction * node.clientWidth * 0.85, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <section aria-labelledby="cases" className="mx-auto max-w-6xl px-5 py-16">
      <div className="mb-6 flex items-end justify-between gap-4">
        <h2 id="cases" className="font-display text-3xl">What the seeded runs show</h2>
        <div className="flex gap-2">
          <button type="button" onClick={() => scroll(-1)} aria-label="Previous scenario" className="size-11 rounded-lg border border-line-strong hover:bg-surface-2">&larr;</button>
          <button type="button" onClick={() => scroll(1)} aria-label="Next scenario" className="size-11 rounded-lg border border-line-strong hover:bg-surface-2">&rarr;</button>
        </div>
      </div>
      <ol ref={track} className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4 [scrollbar-width:thin]">
        {cases.map((item, index) => (
          <li key={item.id} className="w-[min(88%,30rem)] shrink-0 snap-start">
            <article className="flex h-full flex-col gap-4 border-t-2 border-accent pt-4">
              <Image src={item.image} alt={`Screenshot of the ${item.title.toLowerCase()} run`} width={960} height={600}
                className="aspect-[16/10] w-full rounded-lg border border-line object-cover object-top" priority={index === 0} sizes="(max-width: 640px) 88vw, 480px" />
              <h3 className="text-lg font-semibold">{item.title}</h3>
              <p className="flex-1 text-ink-2">{item.outcome}</p>
              <DemoButton next={item.href} label="Open in demo" variant="secondary" />
            </article>
          </li>
        ))}
      </ol>
    </section>
  );
}
