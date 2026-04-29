import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { creditLedger } from "@/db/schema";

type Resolution = "720P" | "1080P";

export function calculateCreditsCost(duration: number, resolution: Resolution): number {
  const base = Math.max(3, Math.min(duration, 15));
  const multiplier = resolution === "1080P" ? 2 : 1;
  return base * multiplier;
}

export async function getUserCredits(userId: string) {
  const result = await db
    .select({
      balance: sql<number>`COALESCE(SUM(${creditLedger.amount}), 0)`,
    })
    .from(creditLedger)
    .where(eq(creditLedger.userId, userId));

  return Number(result[0]?.balance ?? 0);
}
