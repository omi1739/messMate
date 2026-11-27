"use server";

import { db } from "@/lib/db";
import { guardAction, revalidateApp } from "@/lib/action-guard";
import { fail, fieldErrors, formString, succeed } from "@/lib/action-state";
import { billSchema, customBillSchema, isValidObjectId, monthSchema } from "@/lib/validators";
import { shiftMonth } from "@/lib/date";
import { isMonthLocked } from "@/lib/month-lock";

/** Save the fixed monthly utilities. Upserts on (messId, month). */
export async function saveBillAction(_prevState, formData) {
  const { messId } = await guardAction();

  const parsed = billSchema.safeParse({
    month: formString(formData, "month"),
    water: formString(formData, "water") || 0,
    electricity: formString(formData, "electricity") || 0,
    gas: formString(formData, "gas") || 0,
    wifi: formString(formData, "wifi") || 0,
    other: formString(formData, "other") || 0,
  });

  if (!parsed.success) {
    return fail("Please check the amounts.", fieldErrors(parsed.error));
  }

  const { month, ...amounts } = parsed.data;
  if (await isMonthLocked(messId, month)) {
    return fail("This month is locked. Unlock it on the Reports page to edit bills.");
  }

  try {
    await db.bill.upsert({
      where: { messId_month: { messId, month } },
      update: amounts,
      create: { messId, month, ...amounts },
    });
  } catch (error) {
    console.error("[bills] save failed:", error);
    return fail("Could not save utility bills right now. Please try again.");
  }

  revalidateApp();
  return succeed("Utility bills saved.");
}

export async function createCustomBillAction(_prevState, formData) {
  const { messId } = await guardAction();

  const parsed = customBillSchema.safeParse({
    month: formString(formData, "month"),
    title: formString(formData, "title"),
    amount: formString(formData, "amount"),
    notes: formString(formData, "notes"),
  });

  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", fieldErrors(parsed.error));
  }

  const data = parsed.data;
  if (await isMonthLocked(messId, data.month)) {
    return fail("This month is locked. Unlock it on the Reports page to add charges.");
  }

  try {
    await db.customBill.create({
      data: { messId, month: data.month, title: data.title, amount: data.amount, notes: data.notes },
    });
  } catch (error) {
    console.error("[bills] create custom failed:", error);
    return fail("Could not add that charge right now. Please try again.");
  }

  revalidateApp();
  return succeed(`Added "${data.title}".`);
}

export async function updateCustomBillAction(_prevState, formData) {
  const { messId } = await guardAction();

  const billId = formString(formData, "billId");
  if (!isValidObjectId(billId)) return fail("Missing or invalid charge.");

  const parsed = customBillSchema.safeParse({
    month: formString(formData, "month"),
    title: formString(formData, "title"),
    amount: formString(formData, "amount"),
    notes: formString(formData, "notes"),
  });

  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", fieldErrors(parsed.error));
  }

  const data = parsed.data;
  if (await isMonthLocked(messId, data.month)) {
    return fail("This month is locked. Unlock it on the Reports page to edit charges.");
  }

  try {
    const { count } = await db.customBill.updateMany({
      where: { id: billId, messId },
      data: { month: data.month, title: data.title, amount: data.amount, notes: data.notes },
    });

    if (count === 0) return fail("That charge no longer exists.");
  } catch (error) {
    console.error("[bills] update custom failed:", error);
    return fail("Could not update that charge right now. Please try again.");
  }

  revalidateApp();
  return succeed("Charge updated.");
}

export async function deleteCustomBillAction(_prevState, formData) {
  const { messId } = await guardAction();

  const billId = formString(formData, "billId");
  if (!isValidObjectId(billId)) return fail("Missing or invalid charge.");

  try {
    const existing = await db.customBill.findFirst({
      where: { id: billId, messId },
      select: { month: true },
    });
    if (!existing) return fail("That charge no longer exists.");
    if (await isMonthLocked(messId, existing.month)) {
      return fail("This month is locked. Unlock it on the Reports page to remove charges.");
    }

    const { count } = await db.customBill.deleteMany({ where: { id: billId, messId } });
    if (count === 0) return fail("That charge no longer exists.");
  } catch (error) {
    console.error("[bills] delete custom failed:", error);
    return fail("Could not remove that charge right now. Please try again.");
  }

  revalidateApp();
  return succeed("Charge removed.");
}

/**
 * Copies fixed utilities (if unrecorded) and non-duplicate custom charges
 * from the previous month so recurring monthly bills take one click.
 */
export async function copyPreviousBillsAction(_prevState, formData) {
  const { messId } = await guardAction();

  const parsed = monthSchema.safeParse({ month: formString(formData, "month") });
  if (!parsed.success) return fail("Pick a valid month.");

  const { month } = parsed.data;
  if (await isMonthLocked(messId, month)) {
    return fail("This month is locked. Unlock it on the Reports page to copy bills.");
  }

  const prevMonth = shiftMonth(month, -1);

  try {
    const [prevBill, prevCustoms, curBill, curCustoms] = await Promise.all([
      db.bill.findUnique({ where: { messId_month: { messId, month: prevMonth } } }),
      db.customBill.findMany({ where: { messId, month: prevMonth } }),
      db.bill.findUnique({ where: { messId_month: { messId, month } }, select: { id: true } }),
      db.customBill.findMany({ where: { messId, month }, select: { title: true } }),
    ]);

    if (!prevBill && prevCustoms.length === 0) {
      return fail("Nothing recorded in the previous month to copy.");
    }

    let copiedFixed = false;
    if (prevBill && !curBill) {
      await db.bill.create({
        data: {
          messId,
          month,
          water: prevBill.water,
          electricity: prevBill.electricity,
          gas: prevBill.gas,
          wifi: prevBill.wifi,
          other: prevBill.other,
        },
      });
      copiedFixed = true;
    }

    const existingTitles = new Set(curCustoms.map((c) => c.title.trim().toLowerCase()));
    const toCopy = prevCustoms.filter((c) => !existingTitles.has(c.title.trim().toLowerCase()));
    if (toCopy.length > 0) {
      await db.customBill.createMany({
        data: toCopy.map((c) => ({
          messId,
          month,
          title: c.title,
          amount: c.amount,
          notes: c.notes,
        })),
      });
    }

    if (!copiedFixed && toCopy.length === 0) {
      return succeed("This month already has those bills.");
    }

    revalidateApp();
    return succeed(
      `Copied ${copiedFixed ? "utilities" : ""}${copiedFixed && toCopy.length > 0 ? " and " : ""}${
        toCopy.length > 0 ? `${toCopy.length} extra ${toCopy.length === 1 ? "charge" : "charges"}` : ""
      }.`,
    );
  } catch (error) {
    console.error("[bills] copy previous failed:", error);
    return fail("Could not copy last month's bills right now. Please try again.");
  }
}
