import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { loadSettlementForMess } from "@/lib/data/settlement";
import { sortRowsForReport } from "@/lib/settlement";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { currentMonthKey, formatDateLong, isMonthKey, monthLabelWithYear } from "@/lib/date";
import { formatMoney, formatNumber, round2, sumBy } from "@/lib/money";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, StatCard } from "@/components/ui/card";
import { MonthNav } from "@/app/(app)/month-nav";
import { cn } from "@/lib/utils";

export const metadata = {
  title: "Mess Statement",
  robots: { index: false, follow: false },
};

/**
 * Public read-only statement page reached via a revocable MessShareLink token.
 * Excludes member phone numbers, personal notes, and owner email addresses.
 */
export default async function SharedMessPage({ params, searchParams }) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  if (!token || token.length > 64) notFound();

  const share = await db.messShareLink.findUnique({
    where: { token },
    select: {
      mess: { select: { id: true, name: true, currency: true, timezone: true } },
    },
  });
  if (!share?.mess) notFound();

  const mess = share.mess;
  const timezone = mess.timezone || DEFAULT_TIMEZONE;
  const month = isMonthKey(query?.month) ? query.month : currentMonthKey(timezone);
  const settlement = await loadSettlementForMess(mess.id, month);
  const { totals, expenses } = settlement;
  const rows = sortRowsForReport(settlement.rows);
  const currency = mess.currency ?? "BDT";
  const money = (v) => formatMoney(v, { currency });

  const columnTotals = {
    meals: sumBy(rows, (row) => row.meals.total),
    mealCost: sumBy(rows, (row) => row.mealCost),
    rent: sumBy(rows, (row) => row.rent),
    utilities: sumBy(rows, (row) => row.utilities),
    other: sumBy(rows, (row) => row.otherShare),
    total: sumBy(rows, (row) => row.totalBill),
    paid: sumBy(rows, (row) => round2(row.paidTotal + row.outOfPocket)),
    netBalance: round2(sumBy(rows, (row) => row.balance)),
  };

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4 sm:px-6">
          <Brand href={`/m/${token}`} />
          <Badge tone="neutral">Read-only view</Badge>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{mess.name}</h1>
              {settlement.isLocked ? <Badge tone="warning">Finalized</Badge> : null}
            </div>
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">
              Monthly statement · {monthLabelWithYear(month)}
            </p>
          </div>
          <MonthNav month={month} basePath={`/m/${token}`} />
        </header>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Meal rate"
            value={money(totals.mealRate)}
            hint={`${formatNumber(totals.totalMeals, 1)} meals logged`}
          />
          <StatCard
            label="Bazar spending"
            value={money(totals.bazarTotal)}
            hint="Sets the meal rate"
          />
          <StatCard
            label="Utilities & shared"
            value={money(round2(totals.utilityTotal + totals.otherSharedTotal))}
            hint={`Split across ${totals.activeMembers} active members`}
          />
          <StatCard
            label="Outstanding"
            value={money(totals.outstanding)}
            hint={`${money(totals.paidTotal)} collected of ${money(totals.grandTotal)}`}
            tone={totals.outstanding > 0 ? "warning" : "success"}
          />
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Settlement breakdown</CardTitle>
            <CardDescription>
              Every figure below comes directly from this month&rsquo;s logged meals, bazar, and bills.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {rows.length === 0 ? (
              <p className="py-6 text-center text-[13.5px] text-muted-foreground">
                No members recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[42rem] border-collapse text-[12.5px]">
                  <thead>
                    <tr className="border-y border-border text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th scope="col" className="py-2 pr-2 text-left font-semibold">Member</th>
                      <th scope="col" className="px-2 py-2 text-right font-semibold">Meals</th>
                      <th scope="col" className="px-2 py-2 text-right font-semibold">Meal cost</th>
                      <th scope="col" className="px-2 py-2 text-right font-semibold">Rent</th>
                      <th scope="col" className="px-2 py-2 text-right font-semibold">Utilities</th>
                      <th scope="col" className="px-2 py-2 text-right font-semibold">Other</th>
                      <th scope="col" className="px-2 py-2 text-right font-semibold">Total</th>
                      <th scope="col" className="px-2 py-2 text-right font-semibold">Paid</th>
                      <th scope="col" className="py-2 pl-2 text-right font-semibold">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.member.id} className="border-b border-border">
                        <td className="py-2 pr-2 font-medium">
                          {row.member.name}
                          {!row.isActive ? (
                            <span className="ml-1.5 text-[11.5px] font-normal text-muted-foreground">
                              {row.member.status.toLowerCase()}
                            </span>
                          ) : null}
                        </td>
                        <td className="nums px-2 py-2 text-right">{formatNumber(row.meals.total, 1)}</td>
                        <td className="nums px-2 py-2 text-right">{money(row.mealCost)}</td>
                        <td className="nums px-2 py-2 text-right">{row.rent > 0 ? money(row.rent) : "—"}</td>
                        <td className="nums px-2 py-2 text-right">{row.utilities > 0 ? money(row.utilities) : "—"}</td>
                        <td className="nums px-2 py-2 text-right">{row.otherShare > 0 ? money(row.otherShare) : "—"}</td>
                        <td className="nums px-2 py-2 text-right font-semibold">{money(row.totalBill)}</td>
                        <td className="nums px-2 py-2 text-right text-muted-foreground">
                          {money(round2(row.paidTotal + row.outOfPocket))}
                        </td>
                        <td
                          className={cn(
                            "nums py-2 pl-2 text-right font-semibold",
                            row.balance > 0 && "text-danger",
                            row.balance < 0 && "text-success",
                          )}
                        >
                          {row.balance === 0 ? "—" : money(row.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border font-semibold">
                      <td className="py-2 pr-2">Total</td>
                      <td className="nums px-2 py-2 text-right">{formatNumber(columnTotals.meals, 1)}</td>
                      <td className="nums px-2 py-2 text-right">{money(columnTotals.mealCost)}</td>
                      <td className="nums px-2 py-2 text-right">{money(columnTotals.rent)}</td>
                      <td className="nums px-2 py-2 text-right">{money(columnTotals.utilities)}</td>
                      <td className="nums px-2 py-2 text-right">{money(columnTotals.other)}</td>
                      <td className="nums px-2 py-2 text-right">{money(columnTotals.total)}</td>
                      <td className="nums px-2 py-2 text-right">{money(columnTotals.paid)}</td>
                      <td
                        className={cn(
                          "nums py-2 pl-2 text-right",
                          columnTotals.netBalance > 0 && "text-danger",
                          columnTotals.netBalance < 0 && "text-success",
                        )}
                      >
                        {columnTotals.netBalance === 0 ? "—" : money(columnTotals.netBalance)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {expenses.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Recent expenses this month</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border">
                {expenses.slice(0, 12).map((expense) => (
                  <li key={expense.id} className="flex items-center justify-between gap-3 py-2 text-[13px] first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{expense.description}</p>
                      <p className="truncate text-[11.5px] text-muted-foreground">
                        {expense.category.toLowerCase().replace(/_/g, " ")} · {formatDateLong(expense.date)}
                      </p>
                    </div>
                    <span className="nums shrink-0 font-semibold">{money(expense.amount)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </main>
    </div>
  );
}

