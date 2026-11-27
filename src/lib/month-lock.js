import { db } from "@/lib/db";
import { isMonthKey } from "@/lib/date";

/** Returns the MonthLock record when a month is frozen, or null otherwise. */
export async function getMonthLock(messId, month) {
  if (!messId || !isMonthKey(month)) return null;
  return db.monthLock.findUnique({
    where: { messId_month: { messId, month } },
    select: { id: true, month: true, lockedAt: true },
  });
}

/** True when a month has been locked against edits. */
export async function isMonthLocked(messId, month) {
  return Boolean(await getMonthLock(messId, month));
}

