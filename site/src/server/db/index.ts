import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePostgres, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

type Database = PostgresJsDatabase<typeof schema>;

function connect(): Database {
  if (env.databaseUrl.includes("neon.tech")) {
    return drizzleNeon(neon(env.databaseUrl), { schema }) as unknown as Database;
  }
  return drizzlePostgres(postgres(env.databaseUrl, { max: 5 }), { schema });
}

const globalForDb = globalThis as unknown as { rotaDb?: Database };

export const db = globalForDb.rotaDb ?? connect();
globalForDb.rotaDb = db;
export { schema };
