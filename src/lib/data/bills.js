import { cache } from "react";
import { db } from "@/lib/db";
import { requireMessId } from "@/lib/dal";
import { getTimezone } from "@/lib/data/mess";
import { currentMonthKey, isMonthKey, shiftMonth } from "@/lib/date";
import { EMPTY_BILL } from "@/lib/settlement";
import { round2, sumBy } from "@/lib/money";

/** Utility bill + custom charges for a month. */
export const getBills = cache(async (requestedMonth) => {
  const [messId, timezone] = await Promise.all([requireMessId(), getTimezone()]);
  const month = isMonthKey(requestedMonth) ? requestedMonth : currentMonthKey(timezone);
  const previousMonth = shiftMonth(month, -1);

  const [bill, customBills, previous, previousCustomCount, monthLock] = await Promise.all([
    db.bill.findUnique({ where: { messId_month: { messId, month } } }),
    db.customBill.findMany({ where: { messId, month }, orderBy: { createdAt: "asc" } }),
    db.bill.findUnique({ where: { messId_month: { messId, month: previousMonth } } }),
    db.customBill.count({ where: { messId, month: previousMonth } }),
    db.monthLock.findUnique({ where: { messId_month: { messId, month } }, select: { id: true } }),
  ]);

  const current = bill ?? EMPTY_BILL;
  const previousBill = previous ?? EMPTY_BILL;

  const fixedTotal = sumBy(
    [
      current.water,
      current.electricity,
      current.gas,
      current.wifi,
      current.other,
    ],
    (value) => value,
  );
  const customTotal = sumBy(customBills, (item) => item.amount);
  const previousTotal = sumBy(
    [
      previousBill.water,
      previousBill.electricity,
      previousBill.gas,
      previousBill.wifi,
      previousBill.other,
    ],
    (value) => value,
  );

  // Each part is already rounded, but adding two rounded floats can still tip
  // over a representable boundary (0.1 + 0.2), and the header total is what
  // everyone checks their own arithmetic against. Rounded again at the edge.
  const grandTotal = round2(fixedTotal + customTotal);

  return {
    month,
    previousMonth,
    bill: current,
    customBills,
    hasBill: Boolean(bill),
    hasPreviousData: Boolean(previous) || previousCustomCount > 0,
    isLocked: Boolean(monthLock),
    fixedTotal,
    customTotal,
    grandTotal,
    previousTotal,
    delta: round2(fixedTotal - previousTotal),
  };
});
