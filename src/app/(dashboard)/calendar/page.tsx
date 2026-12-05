"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, Timestamp } from "@/lib/firebase/firestore";
import { formatCurrency, cn } from "@/lib/utils";
import { formatSafeDate, getISTDateParts, toSafeDate } from "@/lib/date-utils";
import {
  BillReminder,
  Debt,
  Expense,
  GoalContribution,
  Income,
  SavingsGoal,
  Subscription,
} from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  TrendingUp,
  TrendingDown,
  Search,
} from "lucide-react";
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  addMonths,
  subMonths,
  addWeeks,
  subWeeks,
  addDays,
  subDays,
  getDay,
  addYears,
  differenceInDays,
} from "date-fns";
import { motion } from "framer-motion";

type CalendarEventType =
  | "income"
  | "expense"
  | "bill"
  | "emi"
  | "subscription"
  | "goal_contribution"
  | "goal_target"
  | "debt_due"
  | "debt_emi";

interface CalendarEvent {
  id: string;
  type: CalendarEventType;
  amount: number;
  title: string;
  dayKey: string; // YYYY-MM-DD in IST
  notes?: string;
}

const EVENT_META: Record<
  CalendarEventType,
  { label: string; dotColor: string; badgeClass: string }
> = {
  income: {
    label: "Income",
    dotColor: "bg-emerald-500",
    badgeClass: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  },
  expense: {
    label: "Expense",
    dotColor: "bg-primary",
    badgeClass: "bg-primary/15 text-primary border-primary/30",
  },
  bill: {
    label: "Bill Due",
    dotColor: "bg-amber-500",
    badgeClass: "bg-amber-500/15 text-amber-500 border-amber-500/30",
  },
  emi: {
    label: "EMI Due",
    dotColor: "bg-orange-500",
    badgeClass: "bg-orange-500/15 text-orange-500 border-orange-500/30",
  },
  subscription: {
    label: "Subscription",
    dotColor: "bg-violet-500",
    badgeClass: "bg-violet-500/15 text-violet-400 border-violet-500/30",
  },
  goal_contribution: {
    label: "Savings Contribution",
    dotColor: "bg-cyan-500",
    badgeClass: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
  },
  goal_target: {
    label: "Goal Target",
    dotColor: "bg-sky-500",
    badgeClass: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  },
  debt_due: {
    label: "Debt Due",
    dotColor: "bg-red-500",
    badgeClass: "bg-red-500/15 text-red-400 border-red-500/30",
  },
  debt_emi: {
    label: "Debt Payment",
    dotColor: "bg-amber-500",
    badgeClass: "bg-amber-500/15 text-amber-500 border-amber-500/30",
  },
};

function toLocalDayKey(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

function toISTDayKey(val: unknown): string | null {
  const formatted = formatSafeDate(val, "yyyy-MM-dd", "");
  return formatted || null;
}

export default function CalendarPage() {
  const { user } = useAuthStore();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [bills, setBills] = useState<BillReminder[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [goalContributions, setGoalContributions] = useState<GoalContribution[]>([]);

  const [viewMode, setViewMode] = useState<"monthly" | "weekly" | "daily">("monthly");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [enabledTypes, setEnabledTypes] = useState<Record<string, boolean>>({
    income: true,
    expense: true,
    bills: true,
    subscriptions: true,
    goals: true,
    debts: true,
  });

  const [currentDate, setCurrentDate] = useState<Date>(() => {
    const parts = getISTDateParts(new Date());
    return new Date(parts.year, parts.month - 1, parts.day);
  });

  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    const unsubs = [
      onSnapshotListener(user.uid, "expenses", (d) => setExpenses(d as Expense[])),
      onSnapshotListener(user.uid, "income", (d) => setIncomes(d as Income[])),
      onSnapshotListener(user.uid, "debts", (d) => setDebts(d as Debt[])),
      onSnapshotListener(user.uid, "bills", (d) => setBills(d as BillReminder[])),
      onSnapshotListener(user.uid, "subscriptions", (d) => setSubscriptions(d as Subscription[])),
      onSnapshotListener(user.uid, "savings_goals", (d) => setGoals(d as SavingsGoal[])),
      onSnapshotListener(user.uid, "goal_contributions", (d) =>
        setGoalContributions(d as GoalContribution[])
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user]);

  const todayISTKey = useMemo(() => {
    const p = getISTDateParts(new Date());
    return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  }, []);

  // Build normalized IST calendar events map keyed by YYYY-MM-DD
  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    const pushEvent = (ev: CalendarEvent) => {
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (
          !ev.title.toLowerCase().includes(q) &&
          !(ev.notes || "").toLowerCase().includes(q)
        ) {
          return;
        }
      }
      const list = map.get(ev.dayKey) || [];
      list.push(ev);
      map.set(ev.dayKey, list);
    };

    if (enabledTypes.expense) {
      expenses.forEach((e) => {
        const dayKey = toISTDayKey(e.date);
        if (!dayKey) return;
        pushEvent({
          id: `exp-${e.id}`,
          type: "expense",
          amount: e.amount,
          title: e.merchantName || e.category,
          dayKey,
          notes: e.notes,
        });
      });
    }

    if (enabledTypes.income) {
      incomes.forEach((i) => {
        const dayKey = toISTDayKey(i.date);
        if (!dayKey) return;
        pushEvent({
          id: `inc-${i.id}`,
          type: "income",
          amount: i.amount,
          title: i.source,
          dayKey,
          notes: i.notes,
        });
      });
    }

    if (enabledTypes.bills) {
      bills.forEach((b) => {
        const dayKey = toISTDayKey(b.dueDate);
        if (!dayKey) return;
        pushEvent({
          id: `bill-${b.id}`,
          type: b.isEmi ? "emi" : "bill",
          amount: b.amount,
          title: `${b.isEmi ? "EMI" : "Bill"}: ${b.billName}`,
          dayKey,
          notes: b.notes || `Status: ${b.status}`,
        });
      });
    }

    if (enabledTypes.subscriptions) {
      subscriptions
        .filter((s) => s.status === "active")
        .forEach((s) => {
          const dayKey = toISTDayKey(s.nextRenewalDate);
          if (!dayKey) return;
          pushEvent({
            id: `sub-${s.id}`,
            type: "subscription",
            amount: s.amount,
            title: `Renewal: ${s.name}`,
            dayKey,
            notes: `${s.billingCycle} • ${s.paymentMethod}`,
          });
        });
    }

    if (enabledTypes.goals) {
      goalContributions
        .filter((c) => !c.isReversed)
        .forEach((c) => {
          const dayKey = toISTDayKey(c.date);
          if (!dayKey) return;
          pushEvent({
            id: `gc-${c.id}`,
            type: "goal_contribution",
            amount: c.amount,
            title: `Goal ${c.type}: ${c.goalName || "Savings"}`,
            dayKey,
            notes: c.notes,
          });
        });

      goals
        .filter((g) => g.status === "active")
        .forEach((g) => {
          const dayKey = toISTDayKey(g.targetDate);
          if (!dayKey) return;
          pushEvent({
            id: `gt-${g.id}`,
            type: "goal_target",
            amount: g.targetAmount,
            title: `Goal Target: ${g.name}`,
            dayKey,
            notes: `Saved ${formatCurrency(g.currentSavedAmount)} of ${formatCurrency(g.targetAmount)}`,
          });
        });
    }

    if (enabledTypes.debts) {
      debts
        .filter((d) => d.status === "pending")
        .forEach((d) => {
          const dueKey = toISTDayKey(d.dueDate);
          if (dueKey) {
            pushEvent({
              id: `due-${d.id}`,
              type: "debt_due",
              amount: d.amount,
              title: `Loan Payoff Due: ${d.debtName}`,
              dayKey: dueKey,
              notes: `Payable to ${d.personName}`,
            });
          }

          const startDate = toSafeDate(d.date);
          const dueDate = toSafeDate(d.dueDate);
          if (startDate && dueDate) {
            const repaymentsList = d.repayments || [];
            let nextPaymentDate = startDate;
            if (repaymentsList.length > 0) {
              const last = toSafeDate(repaymentsList[repaymentsList.length - 1].date);
              if (last) nextPaymentDate = last;
            }
            if (d.repaymentFrequency === "daily") nextPaymentDate = addDays(nextPaymentDate, 1);
            else if (d.repaymentFrequency === "weekly") nextPaymentDate = addWeeks(nextPaymentDate, 1);
            else if (d.repaymentFrequency === "monthly") nextPaymentDate = addMonths(nextPaymentDate, 1);
            else if (d.repaymentFrequency === "quarterly") nextPaymentDate = addMonths(nextPaymentDate, 3);
            else if (d.repaymentFrequency === "yearly") nextPaymentDate = addYears(nextPaymentDate, 1);

            const nextKey = toISTDayKey(Timestamp.fromDate(nextPaymentDate));
            if (nextKey && nextKey !== dueKey) {
              const durationInDays = Math.max(1, differenceInDays(dueDate, startDate));
              const T = Math.max(0.01, durationInDays / 365.25);
              const R = d.interestRate || 0;
              const interest =
                d.interestType === "compound"
                  ? d.amount * Math.pow(1 + R / 100, T) - d.amount
                  : d.amount * (R / 100) * T;
              pushEvent({
                id: `demi-${d.id}`,
                type: "debt_emi",
                amount: Math.round(((d.amount + interest) / Math.max(1, Math.round(T * 12))) * 100) / 100,
                title: `Scheduled Debt Payment: ${d.debtName}`,
                dayKey: nextKey,
                notes: `${d.personName}`,
              });
            }
          }
        });
    }

    return map;
  }, [
    expenses,
    incomes,
    bills,
    subscriptions,
    goals,
    goalContributions,
    debts,
    enabledTypes,
    searchQuery,
  ]);

  const displayedDays = useMemo(() => {
    if (viewMode === "daily") return [currentDate];
    if (viewMode === "weekly") {
      return eachDayOfInterval({
        start: startOfWeek(currentDate),
        end: endOfWeek(currentDate),
      });
    }
    return eachDayOfInterval({
      start: startOfMonth(currentDate),
      end: endOfMonth(currentDate),
    });
  }, [viewMode, currentDate]);

  const startOffset = viewMode === "monthly" ? getDay(startOfMonth(currentDate)) : 0;

  const navigatePrev = () => {
    if (viewMode === "monthly") setCurrentDate((d) => subMonths(d, 1));
    else if (viewMode === "weekly") setCurrentDate((d) => subWeeks(d, 1));
    else setCurrentDate((d) => subDays(d, 1));
  };

  const navigateNext = () => {
    if (viewMode === "monthly") setCurrentDate((d) => addMonths(d, 1));
    else if (viewMode === "weekly") setCurrentDate((d) => addWeeks(d, 1));
    else setCurrentDate((d) => addDays(d, 1));
  };

  const periodTitle =
    viewMode === "monthly"
      ? format(currentDate, "MMMM yyyy")
      : viewMode === "weekly"
      ? `${format(startOfWeek(currentDate), "MMM d")} – ${format(
          endOfWeek(currentDate),
          "MMM d, yyyy"
        )}`
      : format(currentDate, "eeee, MMM dd, yyyy");

  const selectedDayEvents = useMemo(
    () => (selectedDayKey ? eventsByDay.get(selectedDayKey) || [] : []),
    [selectedDayKey, eventsByDay]
  );
  const selectedDayTotals = useMemo(() => {
    const inc = selectedDayEvents
      .filter((e) => e.type === "income")
      .reduce((s, e) => s + e.amount, 0);
    const exp = selectedDayEvents
      .filter((e) => e.type === "expense")
      .reduce((s, e) => s + e.amount, 0);
    return { inc, exp };
  }, [selectedDayEvents]);

  return (
    <>
      <PageHeader
        title="Financial Calendar"
        description="Monthly, weekly, and daily IST schedule of income, expenses, bills, EMIs, subscriptions, and savings goals."
        action={
          <div className="flex items-center gap-1.5 bg-card border border-border rounded-xl p-1">
            {(["monthly", "weekly", "daily"] as const).map((mode) => (
              <Button
                key={mode}
                size="xs"
                variant={viewMode === mode ? "default" : "ghost"}
                onClick={() => setViewMode(mode)}
                className="rounded-lg capitalize text-xs h-7 px-3"
              >
                {mode}
              </Button>
            ))}
          </div>
        }
      />

      <div className="space-y-4 select-none">
        {/* Search & Event Type Filters */}
        <div className="bg-card/40 p-4 rounded-2xl border border-border space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search calendar events..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 bg-background/50 border-input text-xs h-9"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: "income", label: "Income", color: "bg-emerald-500" },
                  { key: "expense", label: "Expenses", color: "bg-primary" },
                  { key: "bills", label: "Bills & EMIs", color: "bg-amber-500" },
                  { key: "subscriptions", label: "Subscriptions", color: "bg-violet-500" },
                  { key: "goals", label: "Goals", color: "bg-cyan-500" },
                  { key: "debts", label: "Debts", color: "bg-red-500" },
                ] as const
              ).map((f) => {
                const active = enabledTypes[f.key];
                return (
                  <Button
                    key={f.key}
                    size="xs"
                    variant={active ? "default" : "outline"}
                    onClick={() =>
                      setEnabledTypes((prev) => ({ ...prev, [f.key]: !prev[f.key] }))
                    }
                    className="rounded-xl text-[11px] h-7 px-2.5 gap-1.5"
                  >
                    <span className={cn("h-2 w-2 rounded-full", f.color)} />
                    {f.label}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border/50">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-primary" />
              <span className="text-sm sm:text-base font-bold">{periodTitle}</span>
              <Badge variant="outline" className="text-[10px]">
                Asia/Kolkata
              </Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg" onClick={navigatePrev}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="xs"
                className="h-8 rounded-lg text-xs"
                onClick={() => {
                  const p = getISTDateParts(new Date());
                  setCurrentDate(new Date(p.year, p.month - 1, p.day));
                }}
              >
                Today
              </Button>
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg" onClick={navigateNext}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Daily View */}
        {viewMode === "daily" ? (
          <Card className="glass-card border-border">
            <CardContent className="p-6 space-y-4">
              {(() => {
                const dayKey = toLocalDayKey(currentDate);
                const list = eventsByDay.get(dayKey) || [];
                if (list.length === 0) {
                  return (
                    <p className="py-12 text-center text-xs text-muted-foreground">
                      No financial events recorded or scheduled for {periodTitle}.
                    </p>
                  );
                }
                return (
                  <div className="divide-y divide-border/60">
                    {list.map((ev) => {
                      const meta = EVENT_META[ev.type];
                      return (
                        <div key={ev.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={cn("h-2.5 w-2.5 rounded-full shrink-0", meta.dotColor)} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold capitalize truncate">{ev.title}</p>
                                <Badge variant="outline" className={cn("text-[9px]", meta.badgeClass)}>
                                  {meta.label}
                                </Badge>
                              </div>
                              {ev.notes && (
                                <p className="text-xs text-muted-foreground truncate">{ev.notes}</p>
                              )}
                            </div>
                          </div>
                          <span className="text-sm font-bold shrink-0">{formatCurrency(ev.amount)}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </CardContent>
          </Card>
        ) : (
          /* Monthly / Weekly Grid View */
          <Card className="glass-card border-border overflow-hidden">
            <CardContent className="p-3 sm:p-5">
              <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-muted-foreground mb-3 uppercase tracking-wider">
                <span>Sun</span>
                <span>Mon</span>
                <span>Tue</span>
                <span>Wed</span>
                <span>Thu</span>
                <span>Fri</span>
                <span>Sat</span>
              </div>

              <div className="grid grid-cols-7 gap-2">
                {Array.from({ length: startOffset }).map((_, idx) => (
                  <div
                    key={`offset-${idx}`}
                    className="min-h-[80px] sm:min-h-[100px] rounded-2xl bg-card/5 border border-border/20 opacity-30"
                  />
                ))}

                {displayedDays.map((day) => {
                  const dayKey = toLocalDayKey(day);
                  const list = eventsByDay.get(dayKey) || [];
                  const totalExp = list
                    .filter((e) => e.type === "expense")
                    .reduce((s, e) => s + e.amount, 0);
                  const totalInc = list
                    .filter((e) => e.type === "income")
                    .reduce((s, e) => s + e.amount, 0);
                  const isTodayIST = dayKey === todayISTKey;
                  const uniqueTypes = Array.from(new Set(list.map((e) => e.type)));

                  return (
                    <motion.div
                      key={dayKey}
                      whileHover={{ scale: 1.02 }}
                      onClick={() => {
                        setSelectedDayKey(dayKey);
                        setDetailsOpen(true);
                      }}
                      className={cn(
                        "min-h-[82px] sm:min-h-[105px] rounded-2xl border p-2 flex flex-col justify-between cursor-pointer transition-all",
                        totalExp >= 5000
                          ? "bg-red-950/35 border-red-500/30"
                          : totalExp > 0
                          ? "bg-primary/5 border-primary/20"
                          : totalInc > 0
                          ? "bg-emerald-950/20 border-emerald-500/20"
                          : "bg-card/30 border-border hover:bg-accent/30",
                        isTodayIST && "ring-2 ring-primary ring-offset-2 ring-offset-background"
                      )}
                    >
                      <div className="flex justify-between items-center">
                        <span className={cn("text-xs font-bold", isTodayIST && "text-primary font-black")}>
                          {format(day, "d")}
                        </span>
                        <div className="flex gap-1 items-center flex-wrap justify-end">
                          {uniqueTypes.slice(0, 4).map((t) => (
                            <span
                              key={t}
                              className={cn("h-1.5 w-1.5 rounded-full", EVENT_META[t].dotColor)}
                              title={EVENT_META[t].label}
                            />
                          ))}
                        </div>
                      </div>

                      {viewMode === "weekly" && list.length > 0 && (
                        <div className="space-y-0.5 my-1 overflow-hidden">
                          {list.slice(0, 2).map((ev) => (
                            <p key={ev.id} className="text-[9px] truncate text-foreground/80">
                              • {ev.title}
                            </p>
                          ))}
                        </div>
                      )}

                      <div className="hidden sm:flex flex-col text-[10px] font-bold tracking-tight text-right mt-auto">
                        {totalInc > 0 && (
                          <span className="text-emerald-500 truncate">+{formatCurrency(totalInc)}</span>
                        )}
                        {totalExp > 0 && (
                          <span className="text-primary truncate">-{formatCurrency(totalExp)}</span>
                        )}
                        {totalInc === 0 && totalExp === 0 && list.length > 0 && (
                          <span className="text-[9px] text-amber-500 truncate">
                            {list.length} reminder{list.length > 1 ? "s" : ""}
                          </span>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Day Details Modal */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="sm:max-w-[480px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>{selectedDayKey || "Day Details"}</DialogTitle>
            <DialogDescription>
              All recorded transactions, bills, EMIs, subscriptions, and goals on this date (IST).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-card/60 p-3 rounded-xl border border-border">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-500" />
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block">Income</span>
                  <span className="text-sm font-bold text-emerald-500">
                    {formatCurrency(selectedDayTotals.inc)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <TrendingDown className="h-4 w-4 text-primary" />
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block">Expenses</span>
                  <span className="text-sm font-bold text-primary">
                    {formatCurrency(selectedDayTotals.exp)}
                  </span>
                </div>
              </div>
            </div>

            {selectedDayEvents.length === 0 ? (
              <p className="text-center py-8 text-xs text-muted-foreground">
                No financial events on this date.
              </p>
            ) : (
              <div className="divide-y divide-border/60 max-h-[280px] overflow-y-auto border rounded-xl border-border">
                {selectedDayEvents.map((ev) => {
                  const meta = EVENT_META[ev.type];
                  return (
                    <div key={ev.id} className="flex items-center justify-between p-3 gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-semibold capitalize truncate">{ev.title}</p>
                          <Badge variant="outline" className={cn("text-[9px]", meta.badgeClass)}>
                            {meta.label}
                          </Badge>
                        </div>
                        {ev.notes && (
                          <p className="text-[10px] text-muted-foreground truncate">{ev.notes}</p>
                        )}
                      </div>
                      <span className="text-xs font-bold shrink-0">{formatCurrency(ev.amount)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
