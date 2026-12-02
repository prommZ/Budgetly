"use client";

import { useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, Timestamp } from "@/lib/firebase/firestore";
import { formatCurrency, cn } from "@/lib/utils";
import { toSafeDate } from "@/lib/date-utils";
import { Expense, Income, Debt } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  eachDayOfInterval,
  isSameDay,
  isToday,
  addMonths,
  subMonths,
  getDay,
  addDays,
  addWeeks,
  addYears,
  differenceInDays,
} from "date-fns";
import { motion } from "framer-motion";

interface CalendarEvent {
  id: string;
  type: "income" | "expense" | "debt_due" | "debt_emi";
  amount: number;
  categoryOrSource: string;
  date: Timestamp;
  notes?: string;
}

export default function CalendarPage() {
  const { user } = useAuthStore();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [activeFilter, setActiveFilter] = useState<"all" | "no-data" | "income-only" | "expense" | "high-expense">("all");

  // Filter States
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Get unique categories/sources
  const uniqueCategories = Array.from(
    new Set([
      ...expenses.map((e) => e.category),
      ...incomes.map((i) => i.source),
    ])
  ).filter(Boolean) as string[];

  // Current viewed month date
  const [currentDate, setCurrentDate] = useState<Date>(new Date());

  // Transaction details modal state
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Load Real-time Data
  useEffect(() => {
    if (!user) return;

    const unsubExpenses = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => setExpenses(docs as Expense[])
    );

    const unsubIncomes = onSnapshotListener(
      user.uid,
      "income",
      (docs) => {
        setIncomes(docs as Income[]);
      }
    );

    const unsubDebts = onSnapshotListener(
      user.uid,
      "debts",
      (docs) => setDebts(docs as Debt[])
    );

    return () => {
      unsubExpenses();
      unsubIncomes();
      unsubDebts();
    };
  }, [user]);

  // Calendar generation helpers
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  // Get index day offset for calendar start spacing (0: Sunday, 1: Monday, etc)
  const startOffset = getDay(monthStart);

  // Month navigation actions
  const nextMonth = () => setCurrentDate(addMonths(currentDate, 1));
  const prevMonth = () => setCurrentDate(subMonths(currentDate, 1));

  // Transactions on a specific day
  const getTransactionsForDay = (date: Date) => {
    // 1. Filter expenses
    const dayExpenses = expenses.filter((e) => {
      const eDate = toSafeDate(e.date);
      if (!eDate || !isSameDay(eDate, date)) return false;
      if (selectedType !== "all" && selectedType !== "expense") return false;
      if (selectedCategory !== "all" && e.category !== selectedCategory) return false;
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const categoryMatch = e.category?.toLowerCase().includes(query);
        const notesMatch = e.notes?.toLowerCase().includes(query);
        if (!categoryMatch && !notesMatch) return false;
      }
      return true;
    });

    // 2. Filter incomes
    const dayIncomes = incomes.filter((i) => {
      const iDate = toSafeDate(i.date);
      if (!iDate || !isSameDay(iDate, date)) return false;
      if (selectedType !== "all" && selectedType !== "income") return false;
      if (selectedCategory !== "all" && i.source !== selectedCategory) return false;
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const sourceMatch = i.source?.toLowerCase().includes(query);
        const notesMatch = i.notes?.toLowerCase().includes(query);
        if (!sourceMatch && !notesMatch) return false;
      }
      return true;
    });

    const totalExp = dayExpenses.reduce((sum, e) => sum + e.amount, 0);
    const totalInc = dayIncomes.reduce((sum, i) => sum + i.amount, 0);

    const list: CalendarEvent[] = [
      ...dayExpenses.map((e) => ({
        id: e.id,
        type: "expense" as const,
        amount: e.amount,
        categoryOrSource: e.category,
        date: e.date,
        notes: e.notes,
      })),
      ...dayIncomes.map((i) => ({
        id: i.id,
        type: "income" as const,
        amount: i.amount,
        categoryOrSource: i.source,
        date: i.date,
        notes: i.notes,
      })),
    ];

    // 3. Filter debts
    if (selectedType === "all" || selectedType === "debt") {
      // If a specific category filter is active, skip debts since they are uncategorized in this context
      if (selectedCategory === "all") {
        debts.forEach((d) => {
          if (d.status !== "pending") return;

          const startDate = toSafeDate(d.date);
          const dueDate = toSafeDate(d.dueDate);
          if (!startDate || !dueDate) return;
          const repaymentsList = d.repayments || [];

          // Calculate next payment date
          let nextPaymentDate = startDate;
          if (repaymentsList.length > 0) {
            const lastRepayDate = toSafeDate(repaymentsList[repaymentsList.length - 1].date);
            if (lastRepayDate) nextPaymentDate = lastRepayDate;
          }
          if (d.repaymentFrequency === "daily") nextPaymentDate = addDays(nextPaymentDate, 1);
          else if (d.repaymentFrequency === "weekly") nextPaymentDate = addWeeks(nextPaymentDate, 1);
          else if (d.repaymentFrequency === "monthly") nextPaymentDate = addMonths(nextPaymentDate, 1);
          else if (d.repaymentFrequency === "quarterly") nextPaymentDate = addMonths(nextPaymentDate, 3);
          else if (d.repaymentFrequency === "yearly") nextPaymentDate = addYears(nextPaymentDate, 1);

          if (isSameDay(dueDate, date)) {
            const matchesSearch = !searchQuery ||
              d.debtName.toLowerCase().includes(searchQuery.toLowerCase()) ||
              d.personName.toLowerCase().includes(searchQuery.toLowerCase());

            if (matchesSearch) {
              list.push({
                id: `due-${d.id}`,
                type: "debt_due",
                amount: d.amount,
                categoryOrSource: `Loan Payoff Due: ${d.debtName}`,
                date: d.dueDate,
                notes: `Full loan balance is scheduled to be cleared with ${d.personName}.`,
              });
            }
          } else if (isSameDay(nextPaymentDate, date)) {
            // Estimate EMI amount
            const P = d.amount;
            const R = d.interestRate || 0;
            const endDate = dueDate;
            const durationInDays = differenceInDays(endDate, startDate);
            const T = Math.max(0.01, durationInDays / 365.25);
            const interest =
              d.interestType === "compound"
                ? P * Math.pow(1 + R / 100, T) - P
                : P * (R / 100) * T;
            const totalPayable = P + interest;

            let cyclesPerYear = 12;
            if (d.repaymentFrequency === "daily") cyclesPerYear = 365;
            else if (d.repaymentFrequency === "weekly") cyclesPerYear = 52;
            else if (d.repaymentFrequency === "quarterly") cyclesPerYear = 4;
            else if (d.repaymentFrequency === "yearly") cyclesPerYear = 1;

            const totalCycles = Math.max(1, Math.round(T * cyclesPerYear));
            const emiAmount = totalPayable / totalCycles;

            const matchesSearch = !searchQuery ||
              d.debtName.toLowerCase().includes(searchQuery.toLowerCase()) ||
              d.personName.toLowerCase().includes(searchQuery.toLowerCase());

            if (matchesSearch) {
              list.push({
                id: `emi-${d.id}`,
                type: "debt_emi",
                amount: emiAmount,
                categoryOrSource: `EMI Due: ${d.debtName}`,
                date: Timestamp.fromDate(nextPaymentDate),
                notes: `Estimated payment of ${formatCurrency(emiAmount)} frequency cycle for ${d.personName}.`,
              });
            }
          }
        });
      }
    }

    return { totalExp, totalInc, list };
  };

  // Click handler
  const handleDayClick = (date: Date) => {
    setSelectedDate(date);
    setDetailsOpen(true);
  };

  // Color heatmap code rules:
  // - High expense days (spent > 5000 INR) -> Dark Red
  // - Normal expense days -> Pink
  // - Income only days -> Green
  // - No transaction days -> Neutral
  const getDayHeatmapClass = (totalExp: number, totalInc: number) => {
    if (totalExp > 0) {
      if (totalExp >= 5000) {
        return "bg-red-950/40 text-red-400 border-red-500/30 hover:bg-red-950/60";
      }
      return "bg-primary/5 text-primary border-primary/20 hover:bg-primary/10";
    }
    if (totalInc > 0) {
      return "bg-emerald-950/20 text-emerald-400 border-emerald-500/20 hover:bg-emerald-950/30";
    }
    return "bg-card/30 text-muted-foreground border-border hover:bg-accent/30";
  };

  const selectedDayData = selectedDate ? getTransactionsForDay(selectedDate) : null;

  return (
    <>
      {/* Page Header */}
      <PageHeader
        title="Calendar"
        description="Visualize your daily expenditures and earnings in a heatmap grid."
      />

      <div className="space-y-6 select-none">
        {/* Search & Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-card/40 p-4 rounded-2xl border border-border">
          {/* Search bar */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search details..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 bg-background/50 border-input text-xs h-9"
            />
          </div>

          {/* Type Select Filter */}
          <div>
            <Select value={selectedType} onValueChange={(val) => setSelectedType(val || "all")}>
              <SelectTrigger className="bg-background/50 border-input text-xs h-9">
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="expense">Expenses</SelectItem>
                <SelectItem value="income">Incomes</SelectItem>
                <SelectItem value="debt">Debts</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Category Select Filter */}
          <div>
            <Select value={selectedCategory} onValueChange={(val) => setSelectedCategory(val || "all")}>
              <SelectTrigger className="bg-background/50 border-input text-xs h-9">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border max-h-[200px] overflow-y-auto">
                <SelectItem value="all">All Categories</SelectItem>
                {uniqueCategories.map((cat) => (
                  <SelectItem key={cat} value={cat} className="capitalize text-xs">
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Navigation Control & Heatmap Legends */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-card/40 p-4 rounded-2xl border border-border">
          {/* Controls */}
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <CalendarDays className="h-5 w-5 text-muted-foreground" />
            <span className="text-base font-bold min-w-[140px]">
              {format(currentDate, "MMMM yyyy")}
            </span>
            <div className="flex gap-1 ml-auto sm:ml-4">
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg" onClick={prevMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-lg" onClick={nextMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Heatmap Legends/Filters */}
          <div className="flex flex-wrap items-center gap-2 text-[10px] sm:text-xs font-semibold">
            <button
              onClick={() => setActiveFilter(activeFilter === "no-data" ? "all" : "no-data")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer text-muted-foreground hover:text-foreground",
                activeFilter === "no-data"
                  ? "border-foreground bg-accent text-foreground ring-1 ring-foreground"
                  : "border-transparent bg-transparent"
              )}
            >
              <span className="h-3.5 w-3.5 rounded bg-card border border-border block" />
              No Data
            </button>
            <button
              onClick={() => setActiveFilter(activeFilter === "income-only" ? "all" : "income-only")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer text-muted-foreground hover:text-foreground",
                activeFilter === "income-only"
                  ? "border-emerald-500 bg-emerald-950/20 text-emerald-400 ring-1 ring-emerald-500"
                  : "border-transparent bg-transparent"
              )}
            >
              <span className="h-3.5 w-3.5 rounded bg-emerald-950/20 border border-emerald-500/20 block" />
              Income Only
            </button>
            <button
              onClick={() => setActiveFilter(activeFilter === "expense" ? "all" : "expense")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer text-muted-foreground hover:text-foreground",
                activeFilter === "expense"
                  ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
                  : "border-transparent bg-transparent"
              )}
            >
              <span className="h-3.5 w-3.5 rounded bg-primary/5 border border-primary/20 block" />
              Expense
            </button>
            <button
              onClick={() => setActiveFilter(activeFilter === "high-expense" ? "all" : "high-expense")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer text-muted-foreground hover:text-foreground",
                activeFilter === "high-expense"
                  ? "border-red-500 bg-red-950/40 text-red-400 ring-1 ring-red-500"
                  : "border-transparent bg-transparent"
              )}
            >
              <span className="h-3.5 w-3.5 rounded bg-red-950/40 border border-red-500/30 block" />
              High Expense (≥5K)
            </button>
          </div>
        </div>

        {/* Heatmap Calendar Sheet Grid */}
        <Card className="glass-card border-border overflow-hidden">
          <CardContent className="p-4 sm:p-6">
            {/* Week days labels */}
            <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-muted-foreground mb-3 uppercase tracking-wider">
              <span>Sun</span>
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span>Sat</span>
            </div>

            {/* Calendar Cells Grid */}
            <div className="grid grid-cols-7 gap-2">
              {/* Offset padding spacing cells */}
              {Array.from({ length: startOffset }).map((_, idx) => (
                <div key={`offset-${idx}`} className="aspect-square rounded-2xl bg-card/5 border border-border/20 opacity-30" />
              ))}

              {/* Real day cells */}
              {daysInMonth.map((day) => {
                const { totalExp, totalInc, list } = getTransactionsForDay(day);
                const hasDebtEvent = list.some((tx) => tx.type.startsWith("debt"));
                const isMatch = (() => {
                  if (activeFilter === "all") return true;
                  if (activeFilter === "no-data") return totalExp === 0 && totalInc === 0;
                  if (activeFilter === "income-only") return totalInc > 0 && totalExp === 0;
                  if (activeFilter === "expense") return totalExp > 0;
                  if (activeFilter === "high-expense") return totalExp >= 5000;
                  return true;
                })();

                const displayExp = isMatch ? totalExp : 0;
                const displayInc = isMatch ? totalInc : 0;
                const heatmapClass = getDayHeatmapClass(displayExp, displayInc);
                const isCurrentToday = isToday(day);

                return (
                  <motion.div
                    key={day.toString()}
                    whileHover={isMatch ? { scale: 1.02 } : undefined}
                    className={cn(
                      "aspect-square rounded-2xl border p-2 flex flex-col justify-between transition-all",
                      heatmapClass,
                      isCurrentToday ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "",
                      !isMatch ? "opacity-20 cursor-not-allowed border-border/40" : "cursor-pointer"
                    )}
                    onClick={() => isMatch && handleDayClick(day)}
                  >
                    <div className="flex justify-between items-center">
                      <span className={cn("text-xs font-bold", isCurrentToday ? "text-primary font-black" : "")}>
                        {format(day, "d")}
                      </span>
                      <div className="flex gap-1 items-center">
                        {hasDebtEvent && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Scheduled Debt Payment/Payoff" />
                        )}
                        {isCurrentToday && (
                          <Badge className="h-1.5 w-1.5 rounded-full bg-primary p-0" />
                        )}
                      </div>
                    </div>

                    {/* Tiny stats info inside cell */}
                    <div className="hidden sm:flex flex-col text-[10px] font-bold tracking-tight text-right w-full mt-auto">
                      {displayInc > 0 && (
                        <span className="text-emerald-500 truncate">+{formatCurrency(displayInc)}</span>
                      )}
                      {displayExp > 0 && (
                        <span className="text-primary truncate">-{formatCurrency(displayExp)}</span>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Day Transaction List Details Dialog */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="sm:max-w-[450px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>
              {selectedDate ? format(selectedDate, "eeee, MMMM dd, yyyy") : "Transactions"}
            </DialogTitle>
            <DialogDescription>
              Details of cash movements on this calendar day.
            </DialogDescription>
          </DialogHeader>

          {selectedDayData && (
            <div className="space-y-4">
              {/* Day totals overview */}
              <div className="grid grid-cols-2 gap-3 bg-card/60 p-3.5 rounded-xl border border-border">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                    <TrendingUp className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase font-semibold">Total In</span>
                    <p className="text-sm font-bold text-emerald-500">{formatCurrency(selectedDayData.totalInc)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <TrendingDown className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase font-semibold">Total Out</span>
                    <p className="text-sm font-bold text-primary">{formatCurrency(selectedDayData.totalExp)}</p>
                  </div>
                </div>
              </div>

              {/* Transactions list */}
              {selectedDayData.list.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-foreground">
                  No transaction recorded on this day.
                </div>
              ) : (
                <div className="divide-y divide-border/60 max-h-[260px] overflow-y-auto pr-1 no-scrollbar border rounded-xl bg-card/20 border-border">
                  {selectedDayData.list.map((tx) => (
                    <div key={tx.id} className="flex justify-between items-center p-3 hover:bg-accent/40">
                      <div>
                        <p className="text-xs font-semibold capitalize text-foreground">{tx.categoryOrSource}</p>
                        <p className="text-[10px] text-muted-foreground leading-relaxed truncate max-w-[240px]">
                          {tx.notes || "No extra notes"}
                        </p>
                      </div>
                      <span className={`text-xs font-bold ${
                        tx.type === "income"
                          ? "text-emerald-500"
                          : tx.type.startsWith("debt")
                          ? "text-amber-500 font-semibold"
                          : "text-primary"
                      }`}>
                        {tx.type === "income" ? "+" : tx.type.startsWith("debt") ? "" : "-"}
                        {formatCurrency(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
