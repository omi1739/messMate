"use server";

import { db } from "@/lib/db";
import { guardAction, revalidateApp } from "@/lib/action-guard";
import { fail, formString, succeed } from "@/lib/action-state";
import { monthSchema } from "@/lib/validators";

export async function toggleMonthLockAction(_prevState, formData) {
  const { messId } = await guardAction();

  const parsed = monthSchema.safeParse({ month: formString(formData, "month") });
  if (!parsed.success) return fail("Pick a valid month.");

  const { month } = parsed.data;
  const action = formString(formData, "intent");
  if (action !== "lock" && action !== "unlock") return fail("Invalid action.");

  try {
    if (action === "lock") {
      await db.monthLock.upsert({
        where: { messId_month: { messId, month } },
        update: { lockedAt: new Date() },
        create: { messId, month },
      });
    } else {
      await db.monthLock.deleteMany({ where: { messId, month } });
    }
  } catch (error) {
    console.error("[reports] toggle month lock failed:", error);
    return fail("Could not update month lock state right now.");
  }

  revalidateApp();
  return succeed(action === "lock" ? "Month finalized and locked." : "Month unlocked for editing.");
}

