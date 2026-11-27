"use client";

import { useState } from "react";
import { Check, Copy, Link2, RefreshCw, Trash2 } from "lucide-react";
import { useActionForm, SubmitButton, ActionMessage } from "@/components/ui/form";
import { Field, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { updateProfileAction, changePasswordAction, logoutAction } from "@/app/actions/auth";
import {
  createOrRotateShareLinkAction,
  revokeShareLinkAction,
  updateMessSettingsAction,
} from "@/app/actions/mess";
import { CURRENCIES, DEFAULT_TIMEZONE, TIMEZONES } from "@/lib/constants";

/** Your own name and email. */
export function ProfileForm({ user }) {
  const { state, formAction, pending, formRef } = useActionForm(updateProfileAction);

  return (
    <form ref={formRef} action={formAction} noValidate className="space-y-4">
      <Field label="Your name" htmlFor="name" error={state.errors?.name} required>
        {({ id, invalid, describedBy }) => (
          <Input
            id={id}
            name="name"
            defaultValue={state.values?.name ?? user.name}
            invalid={invalid}
            aria-describedby={describedBy}
            maxLength={60}
            required
          />
        )}
      </Field>

      <Field
        label="Email"
        htmlFor="email"
        hint="Your sign-in address. Contact the platform owner to change it."
      >
        {({ id, describedBy }) => (
          <Input id={id} value={user.email} readOnly disabled aria-describedby={describedBy} />
        )}
      </Field>

      <ActionMessage state={state} />

      <div className="flex justify-end">
        <SubmitButton pending={pending}>Save profile</SubmitButton>
      </div>
    </form>
  );
}

/** Mess name and currency. */
export function MessForm({ mess }) {
  const { state, formAction, pending, formRef } = useActionForm(updateMessSettingsAction);

  return (
    <form ref={formRef} action={formAction} noValidate className="space-y-4">
      <Field label="Mess name" htmlFor="name" error={state.errors?.name} required>
        {({ id, invalid, describedBy }) => (
          <Input
            id={id}
            name="name"
            defaultValue={state.values?.name ?? mess?.name ?? ""}
            invalid={invalid}
            aria-describedby={describedBy}
            maxLength={60}
            required
          />
        )}
      </Field>

      <Field
        label="Currency"
        htmlFor="currency"
        error={state.errors?.currency}
        hint="Used for every amount in the app and on printed reports."
      >
        {({ id, invalid, describedBy }) => (
          <Select
            id={id}
            name="currency"
            defaultValue={state.values?.currency ?? mess?.currency ?? "BDT"}
            invalid={invalid}
            aria-describedby={describedBy}
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Field
        label="Timezone"
        htmlFor="timezone"
        error={state.errors?.timezone}
        hint="Used to decide what day is “Today” on the dashboard and meal log."
      >
        {({ id, invalid, describedBy }) => (
          <Select
            id={id}
            name="timezone"
            defaultValue={state.values?.timezone ?? mess?.timezone ?? DEFAULT_TIMEZONE}
            invalid={invalid}
            aria-describedby={describedBy}
          >
            {TIMEZONES.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <ActionMessage state={state} />

      <div className="flex justify-end">
        <SubmitButton pending={pending}>Save mess settings</SubmitButton>
      </div>
    </form>
  );
}

/** Password change, requiring the current one. */
export function PasswordForm() {
  const { state, formAction, pending, formRef } = useActionForm(changePasswordAction);

  return (
    <form ref={formRef} action={formAction} noValidate className="space-y-4">
      <Field
        label="Current password"
        htmlFor="currentPassword"
        error={state.errors?.currentPassword}
        required
      >
        {({ id, invalid, describedBy }) => (
          <Input
            id={id}
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            invalid={invalid}
            aria-describedby={describedBy}
            required
          />
        )}
      </Field>

      <Field
        label="New password"
        htmlFor="newPassword"
        error={state.errors?.newPassword}
        hint="At least 8 characters, with a letter and a number"
        required
      >
        {({ id, invalid, describedBy }) => (
          <Input
            id={id}
            name="newPassword"
            type="password"
            autoComplete="new-password"
            invalid={invalid}
            aria-describedby={describedBy}
            required
          />
        )}
      </Field>

      <ActionMessage state={state} />

      <div className="flex justify-end">
        <SubmitButton pending={pending}>Change password</SubmitButton>
      </div>
    </form>
  );
}

export function ShareLinkCard({ token }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const { formAction: generateAction, pending: generating, formRef: genRef } = useActionForm(
    createOrRotateShareLinkAction,
    { successToast: true },
  );
  const { formAction: revokeAction, pending: revoking, formRef: revRef } = useActionForm(
    revokeShareLinkAction,
    { successToast: true },
  );

  const sharePath = token ? `/m/${token}` : null;

  async function copyUrl() {
    if (!sharePath) return;
    try {
      const url = `${window.location.origin}${sharePath}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast({ title: "Read-only share link copied.", variant: "success" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Could not copy link.", variant: "error" });
    }
  }

  return (
    <div className="space-y-4">
      {sharePath ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-field)] border border-border bg-surface-muted/60 px-3 py-2">
          <Link2 className="size-4 shrink-0 text-primary" aria-hidden />
          <code className="min-w-0 flex-1 truncate font-mono text-[12.5px]">{sharePath}</code>
          <Button type="button" variant="outline" size="sm" onClick={copyUrl}>
            {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
            {copied ? "Copied" : "Copy URL"}
          </Button>
        </div>
      ) : (
        <p className="text-[13px] text-muted-foreground">
          No active share link. Create one to share a read-only monthly statement with your mess
          members (no phone numbers or private notes are shown).
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <form ref={genRef} action={generateAction}>
          <SubmitButton pending={generating} variant={sharePath ? "outline" : "primary"} size="sm">
            <RefreshCw className="size-3.5" aria-hidden />
            {sharePath ? "Rotate link" : "Create share link"}
          </SubmitButton>
        </form>

        {sharePath ? (
          <form ref={revRef} action={revokeAction}>
            <SubmitButton pending={revoking} variant="ghost" size="sm" className="text-danger hover:bg-danger-subtle">
              <Trash2 className="size-3.5" aria-hidden />
              Revoke
            </SubmitButton>
          </form>
        ) : null}
      </div>
    </div>
  );
}

export function SignOutButton() {
  return (
    <form action={logoutAction}>
      <Button type="submit" variant="outline" className="text-danger hover:bg-danger-subtle">
        Sign out
      </Button>
    </form>
  );
}
