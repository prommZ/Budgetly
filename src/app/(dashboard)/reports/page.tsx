"use client";

import { useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener } from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { toSafeDate, formatSafeDate } from "@/lib/date-utils";
import { exportPDF, exportExcel } from "@/lib/report-generator";
import { Expense, Income } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  FileText,
  Download,
  Calendar as CalendarIcon,
  Printer,
  TrendingUp,
  TrendingDown,
  PiggyBank,
} from "lucide-react";
import {
  format,
  startOfMonth,
  endOfMonth,
  subMonths,
  isWithinInterval,
} from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { toast } from "sonner";

export default function ReportsPage() {
  const { user, profile } = useAuthStore();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);

  // Selected date ranges for report
  const [dateRange, setDateRange] = useState<{ from: Date; to: Date }>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });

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

    return () => {
      unsubExpenses();
      unsubIncomes();
    };
  }, [user]);

  // Filters list according to selected date range
  const filteredExpenses = expenses.filter((e) => {
    const txDate = toSafeDate(e.date);
    return txDate ? isWithinInterval(txDate, { start: dateRange.from, end: dateRange.to }) : false;
  });

  const filteredIncomes = incomes.filter((i) => {
    const txDate = toSafeDate(i.date);
    return txDate ? isWithinInterval(txDate, { start: dateRange.from, end: dateRange.to }) : false;
  });

  // Calculation metrics
  const totalIncome = filteredIncomes.reduce((sum, item) => sum + item.amount, 0);
  const totalExpense = filteredExpenses.reduce((sum, item) => sum + item.amount, 0);
  const totalSavings = Math.max(0, totalIncome - totalExpense);
  const savingsRate = totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 100) : 0;

  // Compile export data schema
  const getExportData = () => {
    return {
      userName: profile?.fullName || profile?.username || user?.displayName || "Budgetly User",
      userEmail: user?.email || "",
      startDate: dateRange.from,
      endDate: dateRange.to,
      expenses: filteredExpenses,
      incomes: filteredIncomes,
      totalIncome,
      totalExpense,
      totalSavings,
      savingsRate,
    };
  };

  const handleDownloadPDF = () => {
    try {
      exportPDF(getExportData());
      toast.success("PDF report generated successfully!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate PDF report");
    }
  };

  const handleDownloadExcel = () => {
    try {
      exportExcel(getExportData());
      toast.success("Excel sheet generated successfully!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate Excel sheet");
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const setShortcutRange = (type: "this-month" | "last-month" | "last-3-months") => {
    const today = new Date();
    if (type === "this-month") {
      setDateRange({ from: startOfMonth(today), to: endOfMonth(today) });
    } else if (type === "last-month") {
      const lm = subMonths(today, 1);
      setDateRange({ from: startOfMonth(lm), to: endOfMonth(lm) });
    } else if (type === "last-3-months") {
      const start = subMonths(today, 2);
      setDateRange({ from: startOfMonth(start), to: endOfMonth(today) });
    }
  };

  return (
    <>
      {/* Page Header */}
      <PageHeader
        title="Reports"
        description="Generate statements, export ledgers, and download financial declarations."
        action={
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <Button
              variant="outline"
              onClick={handlePrint}
              className="flex-1 sm:flex-initial rounded-xl border-input bg-card hover:bg-accent text-xs"
            >
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
            <Button
              variant="outline"
              onClick={handleDownloadExcel}
              className="flex-1 sm:flex-initial rounded-xl border-input bg-card hover:bg-accent text-xs"
            >
              <Download className="mr-2 h-4 w-4" /> Excel
            </Button>
            <Button
              onClick={handleDownloadPDF}
              className="flex-1 sm:flex-initial rounded-xl bg-primary text-white hover:bg-primary/95 text-xs shadow-sm"
            >
              <FileText className="mr-2 h-4 w-4" /> PDF Statement
            </Button>
          </div>
        }
      />

      <div className="space-y-6 select-none print:bg-white print:text-black print:p-0">
        {/* Date Selector Row */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-card/40 p-4 rounded-2xl border border-border print:hidden">
          {/* Shortcuts */}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Button variant="ghost" size="xs" onClick={() => setShortcutRange("this-month")}>
              This Month
            </Button>
            <Button variant="ghost" size="xs" onClick={() => setShortcutRange("last-month")}>
              Last Month
            </Button>
            <Button variant="ghost" size="xs" onClick={() => setShortcutRange("last-3-months")}>
              Last 3 Months
            </Button>
          </div>

          {/* Date Picker trigger */}
          <Popover>
            <PopoverTrigger render={
              <Button variant="outline" className="w-full sm:w-[260px] justify-start text-left font-normal bg-card border-input rounded-xl text-xs">
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateRange.from && dateRange.to
                  ? `${format(dateRange.from, "LLL dd, yyyy")} - ${format(dateRange.to, "LLL dd, yyyy")}`
                  : "Select Period"}
              </Button>
            } />
            <PopoverContent className="w-auto p-0 border-border" align="end">
              <Calendar
                mode="range"
                selected={{ from: dateRange.from, to: dateRange.to }}
                onSelect={(range) => {
                  if (range?.from && range?.to) {
                    setDateRange({ from: range.from, to: range.to });
                  }
                }}
                className="bg-card text-foreground"
              />
            </PopoverContent>
          </Popover>
        </div>

        {/* Report Preview Document */}
        <Card className="glass-card border-border shadow-md overflow-hidden print:border-none print:shadow-none print:bg-transparent">
          {/* Branded printing top banner */}
          <div className="hidden print:block bg-primary p-4 text-white">
            <h1 className="text-xl font-bold">BUDGETLY — REPORT STATEMENT</h1>
            <p className="text-xs">Generated on: {format(new Date(), "yyyy-MM-dd HH:mm")}</p>
          </div>

          <CardHeader className="border-b border-border/60 pb-5">
            <CardTitle className="text-base sm:text-lg">Report Statement Preview</CardTitle>
            <CardDescription className="text-xs">
              Showing entries from {format(dateRange.from, "MMMM dd, yyyy")} to {format(dateRange.to, "MMMM dd, yyyy")}.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6 pt-5">
            {/* Metric Sum cards preview */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="flex items-center gap-3 p-4 rounded-2xl border border-border bg-card/20 print:border-zinc-200">
                <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                  <TrendingUp className="h-4 w-4" />
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold">Total In</span>
                  <p className="text-base font-bold text-emerald-500 mt-0.5">{formatCurrency(totalIncome)}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 rounded-2xl border border-border bg-card/20 print:border-zinc-200">
                <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <TrendingDown className="h-4 w-4" />
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold">Total Out</span>
                  <p className="text-base font-bold text-primary mt-0.5">{formatCurrency(totalExpense)}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 rounded-2xl border border-border bg-card/20 print:border-zinc-200">
                <div className="h-8 w-8 rounded-xl bg-violet-500/10 text-violet-500 flex items-center justify-center shrink-0">
                  <PiggyBank className="h-4 w-4" />
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold">Savings</span>
                  <p className="text-base font-bold text-violet-500 mt-0.5">{formatCurrency(totalSavings)}</p>
                </div>
              </div>
            </div>

            {/* List Table of recent transactions in date range */}
            <div className="space-y-3">
              <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-muted-foreground">Transactions Log</h3>
              {filteredExpenses.length === 0 && filteredIncomes.length === 0 ? (
                <div className="text-center py-12 text-xs text-muted-foreground border border-dashed rounded-2xl">
                  No records found in selected range.
                </div>
              ) : (
                <div className="border border-border/80 rounded-2xl overflow-hidden bg-card/10 print:border-zinc-300">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted/60 text-muted-foreground font-semibold border-b border-border/80 print:bg-zinc-100 print:text-zinc-600">
                        <th className="p-3">Date</th>
                        <th className="p-3">Flow</th>
                        <th className="p-3">Category / Source</th>
                        <th className="p-3">Notes</th>
                        <th className="p-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {/* Render incomes */}
                      {filteredIncomes.map((inc) => (
                        <tr key={inc.id} className="hover:bg-accent/30 print:hover:bg-transparent">
                          <td className="p-3 text-muted-foreground">{formatSafeDate(inc.date, "yyyy-MM-dd")}</td>
                          <td className="p-3"><Badge className="bg-emerald-500/15 text-emerald-500 border-none hover:bg-emerald-500/20 text-[9px] px-1 py-0 select-none">Inflow</Badge></td>
                          <td className="p-3 font-semibold capitalize">{inc.source}</td>
                          <td className="p-3 text-muted-foreground max-w-[140px] truncate">{inc.notes || "-"}</td>
                          <td className="p-3 text-right font-bold text-emerald-500">+{formatCurrency(inc.amount)}</td>
                        </tr>
                      ))}
                      {/* Render expenses */}
                      {filteredExpenses.map((exp) => (
                        <tr key={exp.id} className="hover:bg-accent/30 print:hover:bg-transparent">
                          <td className="p-3 text-muted-foreground">{formatSafeDate(exp.date, "yyyy-MM-dd")}</td>
                          <td className="p-3"><Badge className="bg-primary/10 text-primary border-none hover:bg-primary/15 text-[9px] px-1 py-0 select-none">Outflow</Badge></td>
                          <td className="p-3 font-semibold capitalize">{exp.category}</td>
                          <td className="p-3 text-muted-foreground max-w-[140px] truncate">{exp.notes || "-"}</td>
                          <td className="p-3 text-right font-bold text-primary">-{formatCurrency(exp.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
