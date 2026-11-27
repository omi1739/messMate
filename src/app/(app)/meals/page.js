import { getMealGrid } from "@/lib/data/meals";
import { getSettlement } from "@/lib/data/settlement";
import { getCurrency, getTimezone } from "@/lib/data/mess";
import { currentMonthKey, isMonthKey, monthLabel, weekdayShort, formatDateLong } from "@/lib/date";
import { formatMoney, formatNumber } from "@/lib/money";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, StatCard } from "@/components/ui/card";
import { MonthNav } from "../month-nav";
import { MealGrid } from "./meal-grid";
import { QuickMealLog } from "./quick-meal-log";
import { MealViews } from "./meal-views";

export const metadata = { title: "Meals" };

export default async function MealsPage({ searchParams }) {
  const [params, timezone] = await Promise.all([searchParams, getTimezone()]);
  const month = isMonthKey(params?.month) ? params.month : currentMonthKey(timezone);

  const [grid, settlement, currency] = await Promise.all([
    getMealGrid(month),
    getSettlement(month),
    getCurrency(),
  ]);

  // `getMealGrid` hands back a Map for cheap lookups, which cannot cross the
  // server/client boundary. Flatten it once here into a plain object.
  const cells = {};
  for (const member of grid.members) {
    const row = grid.grid.get(member.id);
    if (!row) continue;
    cells[member.id] = Object.fromEntries(
      [...row.entries()].map(([dayKey, value]) => [
        dayKey,
        { b: value.breakfast, l: value.lunch, d: value.dinner },
      ]),
    );
  }

  const days = grid.days.map((day) => ({
    key: day.key,
    day: day.day,
    isToday: day.isToday,
    isFuture: day.isFuture,
    weekday: weekdayShort(day.date),
  }));

  // A day counts as logged when anybody ate. Checking a single member would
  // undercount, since members join and leave part-way through the month. The
  // cells hold { b, l, d } and carry no `total`, so the sum is done here.
  const loggedDays = grid.days.filter(
    (day) =>
      !day.isFuture &&
      grid.members.some((member) => {
        const cell = cells[member.id]?.[day.key];
        return (cell?.b ?? 0) + (cell?.l ?? 0) + (cell?.d ?? 0) > 0;
      }),
  ).length;
  const elapsedDays = grid.days.filter((day) => !day.isFuture).length;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Meals</h1>
            {grid.isLocked ? <Badge tone="warning">Locked</Badge> : null}
          </div>
          <p className="mt-0.5 text-[13.5px] text-muted-foreground">
            {monthLabel(month, { short: false })} ·{" "}
            {settlement.totals.totalMeals > 0
              ? `${formatNumber(settlement.totals.totalMeals, 1)} meals logged`
              : "nothing logged yet"}
          </p>
        </div>
        <MonthNav month={month} basePath="/meals" />
      </header>

      <section aria-label="Meal summary" className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Meal rate"
          value={formatMoney(settlement.totals.mealRate, { currency })}
          hint={
            settlement.totals.totalMeals > 0
              ? `${formatMoney(settlement.totals.bazarTotal, { currency })} bazar ÷ ${formatNumber(settlement.totals.totalMeals, 1)} meals`
              : "Add bazar spending and meals to calculate"
          }
        />
        <StatCard
          label="Total meals"
          value={formatNumber(settlement.totals.totalMeals, 1)}
          hint={`${settlement.totals.activeMembers} active members`}
        />
        <StatCard
          label="Days logged"
          value={loggedDays}
          hint={
            elapsedDays > 0
              ? `of ${elapsedDays} elapsed · ${elapsedDays - loggedDays} still blank`
              : "no days elapsed yet"
          }
        />
      </section>

      <MealViews
        quick={
          <>
            <Card>
              <CardHeader>
                <CardTitle>Log a day</CardTitle>
                <CardDescription>
                  Pick the day, then tap a member&apos;s meal to mark it. Tapping cycles none, full,
                  half, and saves straight away.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <QuickMealLog
                  members={grid.members.map((member) => ({
                    id: member.id,
                    name: member.name,
                    status: member.status,
                  }))}
                  days={days}
                  cells={cells}
                  todayKey={grid.todayKey}
                />
              </CardContent>
            </Card>

            {grid.todayKey ? (
              <p className="mt-3 text-[12.5px] text-muted-foreground">
                Today is {formatDateLong(grid.todayKey)}. Switch to &ldquo;Whole month&rdquo; to
                back-fill days you have not logged yet.
              </p>
            ) : null}
          </>
        }
        month={
          <Card>
            <CardHeader>
              <CardTitle>Daily log</CardTitle>
              <CardDescription>
                One row per member, one column per day. Values are meal counts and may be halves,
                so 0.5 for someone who ate only dinner. Use this to back-fill or correct days.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <MealGrid
                members={grid.members.map((member) => ({
                  id: member.id,
                  name: member.name,
                  status: member.status,
                }))}
                days={days}
                cells={cells}
              />
            </CardContent>
          </Card>
        }
      />
    </div>
  );
}
