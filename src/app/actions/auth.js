"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { db } from "@/lib/db";
import { assertSameOrigin, getCurrentUser, requireMessId } from "@/lib/dal";
import { checkRateLimit, requestIp, resetRateLimit } from "@/lib/rate-limit";
import { changePasswordSchema, loginSchema, signupSchema } from "@/lib/validators";
import { fail, fieldErrors, formString, safeNextPath, succeed } from "@/lib/action-state";

const BCRYPT_ROUNDS = 12;
const SIGNUP_LIMIT = 10;
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const AUTH_FAIL_LIMIT = 10;
const AUTH_WINDOW_MS = 15 * 60 * 1000;

function superAdminEmail() {
  return (process.env.SUPER_ADMIN_EMAIL ?? "").trim().toLowerCase();
}

/** Create the account and its mess, then sign in. */
export async function signupAction(_prevState, formData) {
  await assertSameOrigin();

  const ip = requestIp(await headers());
  if (!checkRateLimit(`signup:${ip}`, { limit: SIGNUP_LIMIT, windowMs: SIGNUP_WINDOW_MS }).allowed) {
    return fail("Too many signup attempts. Please wait a bit and try again.");
  }

  const parsed = signupSchema.safeParse({
    name: formString(formData, "name"),
    email: formString(formData, "email"),
    password: formString(formData, "password"),
    messName: formString(formData, "messName"),
  });

  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", fieldErrors(parsed.error));
  }

  const { name, email, password, messName } = parsed.data;

  // Return the exact same conflict message as an existing user so /signup
  // cannot be probed to discover the super-admin email address.
  if (email === superAdminEmail()) {
    return fail("That email is already registered.", {
      email: "An account with this email already exists. Try signing in instead.",
    });
  }

  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return fail("That email is already registered.", {
      email: "An account with this email already exists. Try signing in instead.",
    });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  // Standalone MongoDB has no multi-document transaction for nested writes:
  // create the user first, then its mess, and roll back the user if mess
  // creation fails so an orphaned mess-less account can never remain.
  let user;
  try {
    user = await db.user.create({
      data: { name, email, passwordHash },
      select: { id: true },
    });
  } catch (error) {
    if (error?.code === "P2002") {
      return fail("That email is already registered.", {
        email: "An account with this email already exists. Try signing in instead.",
      });
    }
    console.error("[auth] signup user create failed:", error);
    return fail("Could not create your account right now. Please try again.");
  }

  try {
    await db.mess.create({
      data: { ownerId: user.id, name: messName },
      select: { id: true },
    });
  } catch (error) {
    await db.user.deleteMany({ where: { id: user.id } }).catch(() => {});
    console.error("[auth] signup mess create failed:", error);
    return fail("Could not set up your mess right now. Please try again.");
  }

  await signIn("credentials", { email, password, redirectTo: "/dashboard" });
  return succeed("Welcome to MessMate!");
}

/** Standard mess-owner sign-in. */
export async function loginAction(_prevState, formData) {
  await assertSameOrigin();

  const parsed = loginSchema.safeParse({
    email: formString(formData, "email"),
    password: formString(formData, "password"),
  });

  if (!parsed.success) {
    return fail("Enter your email and password.", fieldErrors(parsed.error));
  }

  const { email, password } = parsed.data;
  const ip = requestIp(await headers());
  const limitKey = `owner-login:${ip}:${email.toLowerCase()}`;
  if (!checkRateLimit(limitKey, { limit: AUTH_FAIL_LIMIT, windowMs: AUTH_WINDOW_MS, consume: false }).allowed) {
    return fail("Too many sign-in attempts. Please wait 15 minutes and try again.");
  }

  const redirectTo = safeNextPath(formString(formData, "next"), "/dashboard");

  try {
    await signIn("credentials", { email, password, redirectTo });
  } catch (error) {
    if (error instanceof AuthError) {
      return fail(
        error.type === "CredentialsSignin"
          ? "That email and password combination is not correct."
          : "We could not sign you in. Please try again.",
      );
    }
    // Anything else (notably the post-sign-in redirect) must keep bubbling.
    throw error;
  }

  return succeed("Signed in.");
}

/** Super-admin sign-in. Uses the separate provider, so `isAdmin` is set here and
 *  nowhere else in the codebase. */
export async function adminLoginAction(_prevState, formData) {
  await assertSameOrigin();

  const parsed = loginSchema.safeParse({
    email: formString(formData, "email"),
    password: formString(formData, "password"),
  });

  if (!parsed.success) {
    return fail("Enter the admin email and password.", fieldErrors(parsed.error));
  }

  const ip = requestIp(await headers());
  const limitKey = `admin-login:${ip}`;
  if (!checkRateLimit(limitKey, { limit: AUTH_FAIL_LIMIT, windowMs: AUTH_WINDOW_MS, consume: false }).allowed) {
    return fail("Too many admin sign-in attempts. Please wait 15 minutes and try again.");
  }

  try {
    await signIn("superadmin", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: "/admin",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return fail("Those admin credentials are not correct.");
    }
    throw error;
  }

  return succeed("Signed in as super admin.");
}

export async function logoutAction() {
  await assertSameOrigin();
  await signOut({ redirectTo: "/" });
}

export async function changePasswordAction(_prevState, formData) {
  await assertSameOrigin();

  const user = await getCurrentUser();
  if (!user || user.isAdmin) return fail("You are signed out.");

  const limitKey = `change-password:${user.id}`;
  if (!checkRateLimit(limitKey, { limit: AUTH_FAIL_LIMIT, windowMs: AUTH_WINDOW_MS, consume: false }).allowed) {
    return fail("Too many password attempts. Please wait 15 minutes and try again.");
  }

  const parsed = changePasswordSchema.safeParse({
    currentPassword: formString(formData, "currentPassword"),
    newPassword: formString(formData, "newPassword"),
  });

  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", fieldErrors(parsed.error));
  }

  const record = await db.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  if (!record) return fail("Your account could not be found.");

  const valid = await bcrypt.compare(parsed.data.currentPassword, record.passwordHash);
  if (!valid) {
    checkRateLimit(limitKey, { limit: AUTH_FAIL_LIMIT, windowMs: AUTH_WINDOW_MS, consume: true });
    return fail("That is not your current password.", {
      currentPassword: "Incorrect password.",
    });
  }

  resetRateLimit(limitKey);

  try {
    await db.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(parsed.data.newPassword, BCRYPT_ROUNDS),
        passwordChangedAt: new Date(),
      },
    });
    // Refresh the current browser's session cookie so this device stays signed in
    // while every earlier session on other devices is invalidated immediately.
    await signIn("credentials", {
      email: user.email,
      password: parsed.data.newPassword,
      redirect: false,
    });
  } catch (error) {
    console.error("[auth] failed to update password:", error);
    return fail("Could not update your password. Please try again.");
  }

  return succeed("Password updated. Other devices have been signed out.");
}

export async function updateProfileAction(_prevState, formData) {
  await assertSameOrigin();
  await requireMessId();

  const user = await getCurrentUser();
  if (!user) return fail("You are signed out.");

  const name = formString(formData, "name").trim();
  if (name.length < 2 || name.length > 60) {
    return fail("Please fix the highlighted fields.", {
      name: "Name must be between 2 and 60 characters.",
    });
  }

  try {
    await db.user.update({ where: { id: user.id }, data: { name } });
  } catch (error) {
    console.error("[auth] failed to update profile:", error);
    return fail("Could not update your profile. Please try again.");
  }

  // The sidebar renders the name, and it lives in the shared (app) layout rather
  // than on /settings, so revalidating only the settings page left every other
  // route — and the shell around this one — showing the old name.
  revalidatePath("/", "layout");
  return succeed("Profile updated.");
}
