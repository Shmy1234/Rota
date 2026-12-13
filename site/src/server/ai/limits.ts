import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";

export const today = (now = new Date()) => now.toISOString().slice(0, 10);

export function dailyLimit(isGuest: boolean) {
  return isGuest ? env.guestDailyLimit : env.userDailyLimit;
}

export async function usageOf(subject: string, day = today()) {
  const [row] = await db.select({ count: schema.aiUsage.count }).from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.subject, subject), eq(schema.aiUsage.day, day)));
  return row?.count ?? 0;
}

export async function consume(subject: string, limit: number, day = today()) {
  const [row] = await db.insert(schema.aiUsage).values({ subject, day, count: 1 })
    .onConflictDoUpdate({ target: [schema.aiUsage.subject, schema.aiUsage.day], set: { count: sql`${schema.aiUsage.count} + 1` } })
    .returning({ count: schema.aiUsage.count });
  return { allowed: row.count <= limit, used: Math.min(row.count, limit), limit };
}
