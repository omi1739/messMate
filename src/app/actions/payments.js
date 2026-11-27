"use server";

import { db } from "@/lib/db";
import { guardAction, revalidateApp } from "@/lib/action-guard";
import { fail, fieldErrors, formString, succeed } from "@/lib/action-state";
import { isValidObjectId, paymentInstallmentSchema, paymentSchema } from "@/lib/validators";
import { round2 } from "@/lib/money";
import { isMonthLocked } from "@/lib/month-lock";

/**
 * Record what a member has paid for a month, split across the three heads
 * (seat rent, meals, utilities). Supports both overwriting totals (`mode=set`)
 * and adding an incremental installment (`mode=add`) with payment method & note.
 */
export async function recordPaymentAction(_prevState, formData) {
  const { messId } = await guardAction();

  const mode = formString(formData, "mode") === "add" ? "add" : "set";
  const schema = mode === "add" ? paymentInstallmentSchema : paymentSchema;

  const parsed = schema.safeParse({
    month: formString(formData, "month"),
    memberId: formString(formData, "memberId"),
    rentPaid: formString(formData, "rentPaid") || 0,
    mealPaid: formString(formData, "mealPaid") || 0,
    utilityPaid: formString(formData, "utilityPaid") || 0,
    ...(mode === "add"
      ? {
          method: formString(formData, "method") || "CASH",
          note: formString(formData, "note"),
        }
      : {}),
  });

  if (!parsed.success) {
    return fail("Please check the amounts.", fieldErrors(parsed.error));
  }

  const { month, memberId, rentPaid, mealPaid, utilityPaid } = parsed.data;
  if (!isValidObjectId(memberId)) return fail("That member is not in your mess.");
  if (await isMonthLocked(messId, month)) {
    return fail("This month is locked. Unlock it on the Reports page to update payments.");
  }

  if (mode === "add" && rentPaid === 0 && mealPaid === 0 && utilityPaid === 0) {
    return fail("Enter at least one non-zero payment amount.");
  }

  let member;
  try {
    member = await db.member.findFirst({
      where: { id: memberId, messId },
      select: { id: true, name: true },
    });
    if (!member) return fail("That member is not in your mess.");

    if (mode === "add") {
      const current = await db.payment.findUnique({
        where: { messId_month_memberId: { messId, month, memberId } },
      });
      const nextRent = round2((current?.rentPaid ?? 0) + rentPaid);
      const nextMeal = round2((current?.mealPaid ?? 0) + mealPaid);
      const nextUtility = round2((current?.utilityPaid ?? 0) + utilityPaid);

      await db.payment.upsert({
        where: { messId_month_memberId: { messId, month, memberId } },
        update: { rentPaid: nextRent, mealPaid: nextMeal, utilityPaid: nextUtility },
        create: { messId, month, memberId, rentPaid: nextRent, mealPaid: nextMeal, utilityPaid: nextUtility },
      });

      await db.paymentLog.create({
        data: {
          messId,
          month,
          memberId,
          rentPaid,
          mealPaid,
          utilityPaid,
          method: parsed.data.method,
          note: parsed.data.note,
        },
      });
    } else {
      await db.payment.upsert({
        where: { messId_month_memberId: { messId, month, memberId } },
        update: { rentPaid, mealPaid, utilityPaid },
        create: { messId, month, memberId, rentPaid, mealPaid, utilityPaid },
      });
    }
  } catch (error) {
    console.error("[payments] record failed:", error);
    return fail("Could not record that payment right now. Please try again.");
  }

  revalidateApp();
  return succeed(
    mode === "add"
      ? `Installment added for ${member.name}.`
      : `Payment recorded for ${member.name}.`,
  );
}

/** Mark a member as having paid their full bill for the month, in one go. */
export async function markFullyPaidAction(_prevState, formData) {
  const { messId } = await guardAction();

  // Validated like its sibling. Without this, `getSettlement` silently coerces a
  // bad month to the current one while the upsert below keys on the raw string,
  // minting a Payment row no report will ever read.
  const parsed = paymentSchema
    .pick({ month: true, memberId: true })
    .safeParse({
      month: formString(formData, "month"),
      memberId: formString(formData, "memberId"),
    });
  if (!parsed.success) {
    return fail("That month or member is not valid.", fieldErrors(parsed.error));
  }

  const { month, memberId } = parsed.data;
  if (!isValidObjectId(memberId)) return fail("That member is not in this month's report.");
  if (await isMonthLocked(messId, month)) {
    return fail("This month is locked. Unlock it on the Reports page to update payments.");
  }

  // Reuse the report's own engine so the recorded payment is exactly the
  // amount the report asks for — no second, drifting implementation of the
  // costing rules.
  let row;
  try {
    const { getSettlement } = await import("@/lib/data/settlement");
    const settlement = await getSettlement(month);
    row = settlement.rows.find((item) => item.member.id === memberId);
    if (!row) return fail("That member is not in this month's report.");

    // Credit out-of-pocket expenses first, then record cash payment for the remaining due.
    const rentPaid = row.rent;
    const mealPaid = row.mealCost;
    const utilityPaid = round2(Math.max(0, row.utilities + row.otherShare - row.outOfPocket));

    const deltaRent = round2(rentPaid - row.paid.rent);
    const deltaMeal = round2(mealPaid - row.paid.meals);
    const deltaUtil = round2(utilityPaid - row.paid.utilities);

    await db.payment.upsert({
      where: { messId_month_memberId: { messId, month, memberId } },
      update: { rentPaid, mealPaid, utilityPaid },
      create: { messId, month, memberId, rentPaid, mealPaid, utilityPaid },
    });

    if (deltaRent > 0 || deltaMeal > 0 || deltaUtil > 0) {
      await db.paymentLog.create({
        data: {
          messId,
          month,
          memberId,
          rentPaid: Math.max(0, deltaRent),
          mealPaid: Math.max(0, deltaMeal),
          utilityPaid: Math.max(0, deltaUtil),
          method: "CASH",
          note: "Marked fully paid",
        },
      });
    }
  } catch (error) {
    console.error("[payments] markFullyPaid failed:", error);
    return fail("Could not update that payment right now. Please try again.");
  }

  revalidateApp();
  return succeed(`${row.member.name} marked as fully paid.`);
}
