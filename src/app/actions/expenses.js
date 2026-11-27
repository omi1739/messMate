"use server";

import { db } from "@/lib/db";
import { guardAction, revalidateApp } from "@/lib/action-guard";
import { fail, fieldErrors, formString, succeed } from "@/lib/action-state";
import { expenseSchema, isValidObjectId } from "@/lib/validators";
import { monthKeyFromDate, parseDateInput } from "@/lib/date";
import { isMonthLocked } from "@/lib/month-lock";

function readExpenseForm(formData) {
  return {
    date: formString(formData, "date"),
    category: formString(formData, "category"),
    description: formString(formData, "description"),
    amount: formString(formData, "amount"),
    notes: formString(formData, "notes"),
    paidByMemberId: formString(formData, "paidByMemberId"),
  };
}

async function resolvePayerId(messId, rawId) {
  if (!rawId) return { ok: true, id: null };
  if (!isValidObjectId(rawId)) return { ok: false };
  const member = await db.member.findFirst({
    where: { id: rawId, messId },
    select: { id: true },
  });
  return member ? { ok: true, id: member.id } : { ok: false };
}

export async function createExpenseAction(_prevState, formData) {
  const { messId } = await guardAction();

  const parsed = expenseSchema.safeParse(readExpenseForm(formData));
  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", fieldErrors(parsed.error));
  }

  const data = parsed.data;
  const date = parseDateInput(data.date);
  if (await isMonthLocked(messId, monthKeyFromDate(date))) {
    return fail("This month is locked. Unlock it on the Reports page to add expenses.");
  }

  try {
    const payer = await resolvePayerId(messId, data.paidByMemberId);
    if (!payer.ok) return fail("That payer is not in your mess.", { paidByMemberId: "Invalid member" });

    await db.expense.create({
      data: {
        messId,
        date,
        category: data.category,
        description: data.description,
        amount: data.amount,
        notes: data.notes,
        paidByMemberId: payer.id,
      },
    });
  } catch (error) {
    console.error("[expenses] create failed:", error);
    return fail("Could not record that expense right now. Please try again.");
  }

  revalidateApp();
  return succeed("Expense recorded.");
}

export async function updateExpenseAction(_prevState, formData) {
  const { messId } = await guardAction();

  const expenseId = formString(formData, "expenseId");
  if (!isValidObjectId(expenseId)) return fail("Missing or invalid expense.");

  const parsed = expenseSchema.safeParse(readExpenseForm(formData));
  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", fieldErrors(parsed.error));
  }

  const data = parsed.data;
  const nextDate = parseDateInput(data.date);

  try {
    const existing = await db.expense.findFirst({
      where: { id: expenseId, messId },
      select: { date: true },
    });
    if (!existing) return fail("That expense no longer exists.");

    if (
      (await isMonthLocked(messId, monthKeyFromDate(existing.date))) ||
      (await isMonthLocked(messId, monthKeyFromDate(nextDate)))
    ) {
      return fail("That month is locked. Unlock it on the Reports page to edit expenses.");
    }

    const payer = await resolvePayerId(messId, data.paidByMemberId);
    if (!payer.ok) return fail("That payer is not in your mess.", { paidByMemberId: "Invalid member" });

    const { count } = await db.expense.updateMany({
      where: { id: expenseId, messId },
      data: {
        date: nextDate,
        category: data.category,
        description: data.description,
        amount: data.amount,
        notes: data.notes,
        paidByMemberId: payer.id,
      },
    });

    if (count === 0) return fail("That expense no longer exists.");
  } catch (error) {
    console.error("[expenses] update failed:", error);
    return fail("Could not update that expense right now. Please try again.");
  }

  revalidateApp();
  return succeed("Expense updated.");
}

export async function deleteExpenseAction(_prevState, formData) {
  const { messId } = await guardAction();

  const expenseId = formString(formData, "expenseId");
  if (!isValidObjectId(expenseId)) return fail("Missing or invalid expense.");

  try {
    const existing = await db.expense.findFirst({
      where: { id: expenseId, messId },
      select: { date: true },
    });
    if (!existing) return fail("That expense no longer exists.");
    if (await isMonthLocked(messId, monthKeyFromDate(existing.date))) {
      return fail("This month is locked. Unlock it on the Reports page to delete expenses.");
    }

    const { count } = await db.expense.deleteMany({ where: { id: expenseId, messId } });
    if (count === 0) return fail("That expense no longer exists.");
  } catch (error) {
    console.error("[expenses] delete failed:", error);
    return fail("Could not delete that expense right now. Please try again.");
  }

  revalidateApp();
  return succeed("Expense deleted.");
}
