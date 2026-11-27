"use server";

import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { guardAction, revalidateApp } from "@/lib/action-guard";
import { fail, fieldErrors, formString, succeed } from "@/lib/action-state";
import { messSettingsSchema } from "@/lib/validators";

export async function updateMessSettingsAction(_prevState, formData) {
  const { messId } = await guardAction();

  const timezone = formString(formData, "timezone");
  const parsed = messSettingsSchema.safeParse({
    name: formString(formData, "name"),
    currency: formString(formData, "currency"),
    ...(timezone ? { timezone } : {}),
  });

  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", fieldErrors(parsed.error));
  }

  try {
    const { count } = await db.mess.updateMany({
      where: { id: messId },
      data: {
        name: parsed.data.name,
        currency: parsed.data.currency,
        ...(parsed.data.timezone ? { timezone: parsed.data.timezone } : {}),
      },
    });

    if (count === 0) return fail("Your mess could not be found.");
  } catch (error) {
    console.error("[mess] settings update failed:", error);
    return fail("Could not save mess settings right now. Please try again.");
  }

  revalidateApp();
  return succeed("Mess settings saved.");
}

export async function createOrRotateShareLinkAction() {
  const { messId } = await guardAction();
  const token = randomBytes(18).toString("base64url");

  try {
    await db.messShareLink.upsert({
      where: { messId },
      update: { token, createdAt: new Date() },
      create: { messId, token },
    });
  } catch (error) {
    console.error("[mess] share link upsert failed:", error);
    return fail("Could not generate a share link right now.");
  }

  revalidateApp();
  return succeed("Shareable read-only link generated.");
}

export async function revokeShareLinkAction() {
  const { messId } = await guardAction();

  try {
    await db.messShareLink.deleteMany({ where: { messId } });
  } catch (error) {
    console.error("[mess] share link delete failed:", error);
    return fail("Could not revoke the share link right now.");
  }

  revalidateApp();
  return succeed("Share link revoked.");
}
