import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/server/db/schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const dir = join(process.cwd(), "data", "runs");
const { runs: index } = JSON.parse(readFileSync(join(dir, "index.json"), "utf8")) as { runs: { id: string }[] };
const client = postgres(url, { max: 1, onnotice: () => undefined });
const db = drizzle(client, { schema });

for (const { id } of index) {
  const data = JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8"));
  const row = { id, kind: data.kind, title: data.title, settings: data.settings, data };
  await db.insert(schema.runs).values(row).onConflictDoUpdate({ target: schema.runs.id, set: row });
}
await client.end();
console.log(`seeded ${index.length} runs`);
