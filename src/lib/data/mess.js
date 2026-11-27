import { cache } from "react";
import { db } from "@/lib/db";
import { requireMessId } from "@/lib/dal";
import { DEFAULT_TIMEZONE } from "@/lib/constants";

/** Name + currency + timezone for the signed-in mess. */
export const getMessProfile = cache(async () => {
  const messId = await requireMessId();
  return db.mess.findUnique({
    where: { id: messId },
    select: {
      id: true,
      name: true,
      currency: true,
      timezone: true,
      createdAt: true,
      updatedAt: true,
    },
  });
});

export const getCurrency = cache(async () => {
  const mess = await getMessProfile();
  return mess?.currency ?? "BDT";
});

export const getTimezone = cache(async () => {
  const mess = await getMessProfile();
  return mess?.timezone || DEFAULT_TIMEZONE;
});

export const getShareLink = cache(async () => {
  const messId = await requireMessId();
  return db.messShareLink.findUnique({
    where: { messId },
    select: { token: true, createdAt: true },
  });
});
