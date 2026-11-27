"use client";

import { useState } from "react";
import { CheckCheck, Copy, Download, Lock, Printer, Unlock } from "lucide-react";
import { recordPaymentAction, markFullyPaidAction } from "@/app/actions/payments";
import { toggleMonthLockAction } from "@/app/actions/reports";
import { useActionForm, SubmitButton, ActionMessage } from "@/components/ui/form";
import { Field, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogCloseIcon,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { formatDate } from "@/lib/date";
import { formatMoney, formatNumber } from "@/lib/money";
import { cn } from "@/lib/utils";

/** Print / save-as-PDF button. Printing is a browser capability, not a library. */
export function PrintButton() {
  return (
    <Button variant="outline" onClick={() => window.print()} className="no-print">
      <Printer className="size-4" aria-hidden />
      Print / save as PDF
    </Button>
  );
}

/** Lock / unlock a month from the Reports header so settled books stay frozen. */
export function MonthLockButton({ month, isLocked }) {
  const { state, formAction, pending, formRef } = useActionForm(toggleMonthLockAction, {
    successToast: true,
  });

  return (
    <form ref={formRef} action={formAction} className="no-print">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="intent" value={isLocked ? "unlock" : "lock"} />
      <SubmitButton pending={pending} variant={isLocked ? "secondary" : "outline"} size="sm">
        {isLocked ? <Unlock className="size-3.5" aria-hidden /> : <Lock className="size-3.5" aria-hidden />}
        {isLocked ? "Unlock month" : "Finalize month"}
      </SubmitButton>
      {state?.error ? (
        <span role="alert" className="sr-only">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}

/** Escape spreadsheet formula prefixes so downloaded CSVs are safe to open in Excel. */
function safeCsvCell(value) {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/** WhatsApp/plain-text summary copy + CSV download for the settlement table. */
export function ReportExportActions({ messName, month, monthTitle, totals, rows, currency }) {
  const { toast } = useToast();

  async function copySummary() {
    const money = (v) => formatMoney(v, { currency });
    const lines = [
      `*${messName || "MessMate"} — ${monthTitle}*`,
      `Meal rate: ${money(totals.mealRate)} (${formatNumber(totals.totalMeals, 1)} meals)`,
      `Bazar: ${money(totals.bazarTotal)} | Utilities: ${money(totals.utilityTotal)} | Other: ${money(totals.otherSharedTotal)}`,
      "",
      ...rows.map((row) => {
        const bal =
          row.balance > 0
            ? `owes ${money(row.balance)}`
            : row.balance < 0
              ? `refund ${money(Math.abs(row.balance))}`
              : "settled";
        return `• ${row.member.name}: ${formatNumber(row.meals.total, 1)} meals, bill ${money(row.totalBill)}, paid ${money(row.paidTotal + row.outOfPocket)} → ${bal}`;
      }),
      "",
      `Total billed: ${money(totals.grandTotal)} | Collected: ${money(totals.paidTotal)} | Outstanding: ${money(totals.outstanding)}`,
    ];

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast({ title: "Settlement summary copied to clipboard.", variant: "success" });
    } catch {
      toast({ title: "Could not access clipboard.", variant: "error" });
    }
  }

  function downloadCsv() {
    const header = [
      "Member",
      "Status",
      "Meals",
      "Meal Cost",
      "Seat Rent",
      "Utilities",
      "Other Shared",
      "Total Bill",
      "Cash Paid",
      "Out of Pocket",
      "Balance",
    ];
    const csvRows = [
      header.map(safeCsvCell).join(","),
      ...rows.map((row) =>
        [
          row.member.name,
          row.member.status,
          row.meals.total,
          row.mealCost,
          row.rent,
          row.utilities,
          row.otherShare,
          row.totalBill,
          row.paidTotal,
          row.outOfPocket,
          row.balance,
        ]
          .map(safeCsvCell)
          .join(","),
      ),
    ];

    const blob = new Blob([`\uFEFF${csvRows.join("\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `messmate-${month}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" onClick={copySummary}>
        <Copy className="size-3.5" aria-hidden />
        Copy summary
      </Button>
      <Button variant="outline" size="sm" onClick={downloadCsv}>
        <Download className="size-3.5" aria-hidden />
        Export CSV
      </Button>
    </div>
  );
}

/** "Settle up" per member, plus installment/manual payment entry. */
export function PaymentControls({ month, rows, logs = [], currency, isLocked = false }) {
  const [editing, setEditing] = useState(null); // row | null

  const logsByMember = new Map();
  for (const log of logs) {
    const list = logsByMember.get(log.memberId) ?? [];
    list.push(log);
    logsByMember.set(log.memberId, list);
  }

  return (
    <>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.member.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-medium">{row.member.name}</p>
              <p className="truncate text-[11.5px] text-muted-foreground">
                {row.paidTotal > 0 || row.outOfPocket > 0
                  ? `${formatMoney(row.paidTotal, { currency })} paid${
                      row.outOfPocket > 0
                        ? ` + ${formatMoney(row.outOfPocket, { currency })} out-of-pocket`
                        : ""
                    } of ${formatMoney(row.totalBill, { currency })}`
                  : `Nothing paid of ${formatMoney(row.totalBill, { currency })}`}
              </p>
            </div>

            <span
              className={cn(
                "nums w-24 shrink-0 text-right text-[13.5px] font-semibold",
                row.balance > 0 && "text-danger",
                row.balance < 0 && "text-success",
                row.balance === 0 && "text-muted-foreground",
              )}
            >
              {row.balance === 0 ? "settled" : formatMoney(Math.abs(row.balance), { currency })}
            </span>

            <div className="flex shrink-0 items-center gap-1">
              {row.balance <= 0 ? (
                <Badge tone="success" className="mr-1">
                  <CheckCheck className="size-3" aria-hidden />
                  {row.balance < 0 ? "overpaid" : "paid"}
                </Badge>
              ) : (
                <MarkPaid month={month} row={row} currency={currency} disabled={isLocked} />
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditing(row)}
                disabled={isLocked}
                aria-label={`Record a payment from ${row.member.name}`}
              >
                Record
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {editing ? (
        <PaymentDialog
          month={month}
          row={editing}
          memberLogs={logsByMember.get(editing.member.id) ?? []}
          currency={currency}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

function MarkPaid({ month, row, currency, disabled }) {
  const { state, formAction, pending, formRef } = useActionForm(markFullyPaidAction, {
    successToast: true,
  });

  return (
    <form ref={formRef} action={formAction} className="contents">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="memberId" value={row.member.id} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        loading={pending}
        disabled={disabled}
        title={`Record ${formatMoney(row.balance, { currency })} remaining for ${row.member.name}`}
      >
        {pending ? "Saving" : "Mark paid"}
      </Button>
      {state?.error ? (
        <span role="alert" className="w-full text-[11.5px] text-danger">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}

function PaymentDialog({ month, row, memberLogs, currency, onClose }) {
  const [mode, setMode] = useState("add");
  const { state, formAction, pending, formRef } = useActionForm(recordPaymentAction, { onSuccess: onClose });

  return (
    <Dialog open onClose={onClose} label={`Payment from ${row.member.name}`}>
      <form ref={formRef} action={formAction} noValidate>
        <DialogHeader>
          <div>
            <DialogTitle>Payment from {row.member.name}</DialogTitle>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              Billed {formatMoney(row.totalBill, { currency })}
              {row.outOfPocket > 0
                ? ` · ${formatMoney(row.outOfPocket, { currency })} out-of-pocket credit`
                : ""}
              {" · "}
              {row.balance > 0
                ? `owes ${formatMoney(row.balance, { currency })}`
                : row.balance < 0
                  ? `overpaid by ${formatMoney(Math.abs(row.balance), { currency })}`
                  : "fully settled"}
            </p>
          </div>
          <DialogCloseIcon onClick={onClose} />
        </DialogHeader>

        <DialogBody>
          <div className="space-y-4">
            <input type="hidden" name="month" value={month} />
            <input type="hidden" name="memberId" value={row.member.id} />
            <input type="hidden" name="mode" value={mode} />

            <Tabs
              value={mode}
              onChange={setMode}
              tabs={[
                { value: "add", label: "Add installment" },
                { value: "set", label: "Edit totals" },
              ]}
            >
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field
                    label={mode === "add" ? "Rent (+)" : "Rent paid"}
                    htmlFor="rentPaid"
                    error={state.errors?.rentPaid}
                    hint={currency}
                  >
                    {({ id, invalid, describedBy }) => (
                      <Input
                        key={`${mode}-rent`}
                        id={id}
                        name="rentPaid"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        invalid={invalid}
                        aria-describedby={describedBy}
                        defaultValue={mode === "set" ? row.paid.rent : 0}
                      />
                    )}
                  </Field>
                  <Field
                    label={mode === "add" ? "Meals (+)" : "Meals paid"}
                    htmlFor="mealPaid"
                    error={state.errors?.mealPaid}
                    hint={currency}
                  >
                    {({ id, invalid, describedBy }) => (
                      <Input
                        key={`${mode}-meal`}
                        id={id}
                        name="mealPaid"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        invalid={invalid}
                        aria-describedby={describedBy}
                        defaultValue={mode === "set" ? row.paid.meals : 0}
                      />
                    )}
                  </Field>
                  <Field
                    label={mode === "add" ? "Shared (+)" : "Shared costs paid"}
                    htmlFor="utilityPaid"
                    error={state.errors?.utilityPaid}
                    hint={`${currency} · utilities + other`}
                  >
                    {({ id, invalid, describedBy }) => (
                      <Input
                        key={`${mode}-util`}
                        id={id}
                        name="utilityPaid"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        invalid={invalid}
                        aria-describedby={describedBy}
                        defaultValue={mode === "set" ? row.paid.utilities : 0}
                      />
                    )}
                  </Field>
                </div>

                {mode === "add" ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Method" htmlFor="method" error={state.errors?.method}>
                      {({ id, invalid, describedBy }) => (
                        <Select
                          id={id}
                          name="method"
                          defaultValue="CASH"
                          invalid={invalid}
                          aria-describedby={describedBy}
                        >
                          {PAYMENT_METHODS.map((value) => (
                            <option key={value} value={value}>
                              {PAYMENT_METHOD_LABELS[value]}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                    <Field label="Note" htmlFor="note" error={state.errors?.note}>
                      {({ id, invalid, describedBy }) => (
                        <Input
                          id={id}
                          name="note"
                          placeholder="Optional receipt or ref"
                          maxLength={160}
                          invalid={invalid}
                          aria-describedby={describedBy}
                        />
                      )}
                    </Field>
                  </div>
                ) : (
                  <p className="text-[12px] leading-relaxed text-muted-foreground">
                    These replace whatever was recorded before, so edit the cumulative totals directly.
                    Overpayment is allowed.
                  </p>
                )}
              </div>
            </Tabs>

            {memberLogs.length > 0 ? (
              <div className="rounded-[var(--radius-field)] border border-border bg-surface-muted/50 p-3">
                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Recent installments ({memberLogs.length})
                </p>
                <ul className="mt-2 space-y-1.5 text-[12px]">
                  {memberLogs.slice(0, 5).map((log) => {
                    const total = log.rentPaid + log.mealPaid + log.utilityPaid;
                    return (
                      <li key={log.id} className="flex items-center justify-between gap-2">
                        <span className="truncate text-muted-foreground">
                          {formatDate(log.createdAt)} · {PAYMENT_METHOD_LABELS[log.method] ?? log.method}
                          {log.note ? ` — ${log.note}` : ""}
                        </span>
                        <span className="nums shrink-0 font-medium">
                          +{formatMoney(total, { currency })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            <ActionMessage state={state} />
          </div>
        </DialogBody>

        <DialogFooter>
          <DialogClose onClick={onClose}>Cancel</DialogClose>
          <SubmitButton pending={pending}>
            {mode === "add" ? "Add installment" : "Save totals"}
          </SubmitButton>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
