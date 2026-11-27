import { db } from "@/lib/db";
import { currentMonthKey, monthKeyFromDate } from "@/lib/date";

/**
 * Preserves a member's prior `status` and `rent` for any past months where the
 * mess recorded activity, before a mutation changes them for the current month.
 *
 * Only writes missing snapshots (`create` guarded by existing keys), so the
 * oldest recorded terms for a past month remain locked once captured.
 */
export async function snapshotMemberForPastMonths(messId, memberId, previous) {
  const current = currentMonthKey();

  const [bills, customBills, payments, meals, expenses, existing] = await Promise.all([
    db.bill.findMany({ where: { messId }, select: { month: true } }),
    db.customBill.findMany({ where: { messId }, select: { month: true } }),
    db.payment.findMany({ where: { messId }, select: { month: true } }),
    db.meal.findMany({ where: { messId }, select: { date: true } }),
    db.expense.findMany({ where: { messId }, select: { date: true } }),
    db.memberSnapshot.findMany({
      where: { messId, memberId },
      select: { month: true },
    }),
  ]);

  const pastMonths = new Set();
  for (const row of [...bills, ...customBills, ...payments]) {
    if (row.month < current) pastMonths.add(row.month);
  }
  for (const row of [...meals, ...expenses]) {
    const key = monthKeyFromDate(row.date);
    if (key < current) pastMonths.add(key);
  }

  // Also ensure the month they joined (if past) is covered if they existed then.
  if (previous.joiningDate) {
    const joinedMonth = monthKeyFromDate(previous.joiningDate);
    for (const month of [...pastMonths]) {
      if (month < joinedMonth) pastMonths.delete(month);
    }
  }

  const alreadySnapshotted = new Set(existing.map((row) => row.month));
  const missing = [...pastMonths].filter((month) => !alreadySnapshotted.has(month));
  if (missing.length === 0) return;

  await db.memberSnapshot.createMany({
    data: missing.map((month) => ({
      messId,
      month,
      memberId,
      status: previous.status,
      rent: previous.rent,
    })),
  });
}

