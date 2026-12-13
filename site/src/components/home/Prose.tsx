export function Prose({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-2xl px-5 py-14 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:mt-3 [&_p]:text-ink-2 [&_ul]:mt-3 [&_ul]:text-ink-2">
      <h1 className="font-display text-4xl">{title}</h1>
      {children}
    </article>
  );
}
