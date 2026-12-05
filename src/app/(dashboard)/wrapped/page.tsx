"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener } from "@/lib/firebase/firestore";
import { buildYearlyWrappedSummary } from "@/lib/wrapped";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { formatCurrency } from "@/lib/utils";
import {
  Asset,
  Budget,
  Expense,
  FinancialSnapshot,
  Income,
  SavingsGoal,
  Subscription,
} from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { Sparkles, Share2, ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { jsPDF } from "jspdf";
import { toast } from "sonner";

export default function WrappedPage() {
  const { user } = useAuthStore();
  const currentMonth = useCurrentISTMonth();
  const [selectedYear, setSelectedYear] = useState<number>(currentMonth.year);
  const [slideIndex, setSlideIndex] = useState(0);
  const [loading, setLoading] = useState(true);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [snapshots, setSnapshots] = useState<FinancialSnapshot[]>([]);

  useEffect(() => {
    if (!user) return;
    const unsubs = [
      onSnapshotListener(user.uid, "expenses", (d) => {
        setExpenses(d as Expense[]);
        setLoading(false);
      }),
      onSnapshotListener(user.uid, "income", (d) => setIncomes(d as Income[])),
      onSnapshotListener(user.uid, "budgets", (d) => setBudgets(d as Budget[])),
      onSnapshotListener(user.uid, "assets", (d) => setAssets(d as Asset[])),
      onSnapshotListener(user.uid, "savings_goals", (d) => setGoals(d as SavingsGoal[])),
      onSnapshotListener(user.uid, "subscriptions", (d) => setSubscriptions(d as Subscription[])),
      onSnapshotListener(user.uid, "financial_snapshots", (d) =>
        setSnapshots(d as FinancialSnapshot[])
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user]);

  const wrapped = useMemo(
    () =>
      buildYearlyWrappedSummary({
        year: selectedYear,
        expenses,
        incomes,
        budgets,
        assets,
        goals,
        subscriptions,
        snapshots,
      }),
    [selectedYear, expenses, incomes, budgets, assets, goals, subscriptions, snapshots]
  );

  const yearOptions = [
    currentMonth.year,
    currentMonth.year - 1,
    currentMonth.year - 2,
    currentMonth.year - 3,
  ];

  const storySlides = [
    {
      title: `Your ${wrapped.year} Money Story`,
      highlight: `${wrapped.savingsRate}% Savings Rate`,
      subtitle: `You earned ${formatCurrency(wrapped.totalIncome)}, spent ${formatCurrency(
        wrapped.totalExpenses
      )}, and saved ${formatCurrency(wrapped.totalSavings)}.`,
    },
    {
      title: "Peak & Calmest Spending Months",
      highlight: wrapped.highestSpendingMonth
        ? wrapped.highestSpendingMonth.label
        : "No monthly spend yet",
      subtitle: wrapped.highestSpendingMonth
        ? `Highest spend: ${formatCurrency(wrapped.highestSpendingMonth.amount)} • Lowest spend: ${
            wrapped.lowestSpendingMonth
              ? `${wrapped.lowestSpendingMonth.label} (${formatCurrency(
                  wrapped.lowestSpendingMonth.amount
                )})`
              : "N/A"
          }`
        : "Record expenses in this year to see monthly highlights.",
    },
    {
      title: "Top Spending Category",
      highlight: wrapped.biggestCategory
        ? `${wrapped.biggestCategory.icon} ${wrapped.biggestCategory.label}`
        : "No category data",
      subtitle: wrapped.biggestCategory
        ? `${formatCurrency(wrapped.biggestCategory.amount)} (${wrapped.biggestCategory.percentage}% of annual spending)`
        : "No expenses recorded for this year.",
    },
    {
      title: "Wealth, Goals & Subscriptions",
      highlight: `${wrapped.goalsCompletedInYear} Goal(s) Achieved`,
      subtitle: `Portfolio gain: ${formatCurrency(wrapped.investmentGain)} • Annual subscriptions: ${formatCurrency(
        wrapped.annualSubscriptionEstimate
      )}${
        wrapped.netWorthChange !== null
          ? ` • Net worth change: ${formatCurrency(wrapped.netWorthChange)}`
          : ""
      }`,
    },
  ];

  const handleDownloadWrappedPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text(`Budgetly ${wrapped.year} Financial Wrapped`, 14, 20);
    doc.setFontSize(11);
    doc.text(`Generated: ${new Date().toISOString().slice(0, 10)} (Privacy-safe summary)`, 14, 28);
    doc.text(`Total Annual Income: INR ${wrapped.totalIncome.toLocaleString("en-IN")}`, 14, 42);
    doc.text(`Total Annual Expenses: INR ${wrapped.totalExpenses.toLocaleString("en-IN")}`, 14, 50);
    doc.text(`Total Annual Savings: INR ${wrapped.totalSavings.toLocaleString("en-IN")} (${wrapped.savingsRate}%)`, 14, 58);
    if (wrapped.biggestCategory) {
      doc.text(
        `Top Category: ${wrapped.biggestCategory.label} (INR ${wrapped.biggestCategory.amount.toLocaleString("en-IN")})`,
        14,
        66
      );
    }
    doc.text(`Goals Completed: ${wrapped.goalsCompletedInYear}`, 14, 74);
    doc.text(`Budget Utilization: ${wrapped.budgetUtilizationPercent}%`, 14, 82);
    doc.save(`budgetly_wrapped_${wrapped.year}.pdf`);
    toast.success(`Downloaded ${wrapped.year} Wrapped PDF`);
  };

  const handleCopyPrivacySafeCard = async () => {
    const shareText = [
      `Budgetly ${wrapped.year} Financial Wrapped`,
      `• Savings Rate: ${wrapped.savingsRate}%`,
      wrapped.biggestCategory
        ? `• Top Category: ${wrapped.biggestCategory.label} (${wrapped.biggestCategory.percentage}%)`
        : null,
      `• Budget Utilization: ${wrapped.budgetUtilizationPercent}%`,
      `• Goals Completed: ${wrapped.goalsCompletedInYear}`,
      `(No account numbers or private balances included)`,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(shareText);
      toast.success("Privacy-safe summary copied to clipboard!");
    } catch {
      toast.info(shareText);
    }
  };

  return (
    <>
      <PageHeader
        title="Yearly Financial Wrapped"
        description="Your interactive annual financial story — grounded strictly in real historical records."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={String(selectedYear)}
              onValueChange={(v) => {
                setSelectedYear(Number(v));
                setSlideIndex(0);
              }}
            >
              <SelectTrigger className="w-[110px] rounded-xl h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={handleCopyPrivacySafeCard} className="rounded-xl text-xs">
              <Share2 className="mr-1.5 h-3.5 w-3.5" /> Share Card
            </Button>
            <Button size="sm" onClick={handleDownloadWrappedPDF} className="rounded-xl text-xs">
              <FileText className="mr-1.5 h-3.5 w-3.5" /> Download PDF
            </Button>
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : !wrapped.hasData ? (
        <Card className="glass-card border-border p-10 text-center space-y-2">
          <Sparkles className="h-8 w-8 text-primary mx-auto" />
          <h3 className="text-base font-bold">No records found for {selectedYear}</h3>
          <p className="text-xs text-muted-foreground">
            Budgetly never fabricates missing historical values. Select another year or start logging transactions.
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Interactive Story Carousel */}
          <Card className="glass-card border-primary/30 bg-gradient-to-br from-primary/15 via-card to-violet-500/10 overflow-hidden">
            <CardContent className="p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between">
                <Badge className="bg-primary text-white border-none text-xs">
                  <Sparkles className="mr-1 h-3 w-3" /> {wrapped.year} Wrapped • Slide{" "}
                  {slideIndex + 1}/{storySlides.length}
                </Badge>
                <div className="flex gap-1.5">
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8 rounded-full"
                    onClick={() =>
                      setSlideIndex((i) => (i - 1 + storySlides.length) % storySlides.length)
                    }
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8 rounded-full"
                    onClick={() => setSlideIndex((i) => (i + 1) % storySlides.length)}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={slideIndex}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.25 }}
                  className="py-4 space-y-2"
                >
                  <p className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
                    {storySlides[slideIndex].title}
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-black text-primary tracking-tight">
                    {storySlides[slideIndex].highlight}
                  </h2>
                  <p className="text-sm text-foreground/90 max-w-2xl">
                    {storySlides[slideIndex].subtitle}
                  </p>
                </motion.div>
              </AnimatePresence>

              <div className="flex gap-1.5">
                {storySlides.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSlideIndex(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      slideIndex === idx ? "w-8 bg-primary" : "w-3 bg-muted"
                    }`}
                  />
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Key Annual Numbers */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] uppercase text-muted-foreground font-semibold">
                Annual Income
              </span>
              <p className="text-xl font-black text-emerald-500 mt-1">
                {formatCurrency(wrapped.totalIncome)}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] uppercase text-muted-foreground font-semibold">
                Annual Expenses
              </span>
              <p className="text-xl font-black text-primary mt-1">
                {formatCurrency(wrapped.totalExpenses)}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] uppercase text-muted-foreground font-semibold">
                Annual Savings
              </span>
              <p className="text-xl font-black text-foreground mt-1">
                {formatCurrency(wrapped.totalSavings)}
              </p>
            </Card>
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] uppercase text-muted-foreground font-semibold">
                Budget Performance
              </span>
              <p className="text-xl font-black text-sky-500 mt-1">
                {wrapped.budgetUtilizationPercent}% Used
              </p>
            </Card>
          </div>

          {/* Monthly Trend + Top Categories + Largest Transactions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="glass-card border-border lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-sm">{wrapped.year} Monthly Cashflow</CardTitle>
                <CardDescription className="text-xs">
                  Income vs Expenses across all 12 months of {wrapped.year}.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-[260px]">
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={wrapped.monthlySeries}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(v: any) => formatCurrency(Number(v || 0))} />
                    <Bar dataKey="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Expenses" fill="#ff5b8a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-sm">Top Categories & Largest Spends</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="space-y-2">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">
                    Top Categories
                  </p>
                  {wrapped.topCategories.map((c) => (
                    <div key={c.key} className="flex justify-between">
                      <span>
                        {c.icon} {c.label}
                      </span>
                      <span className="font-bold">
                        {formatCurrency(c.amount)} ({c.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 pt-2 border-t border-border/50">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">
                    Largest Transactions
                  </p>
                  {wrapped.largestTransactions.map((tx) => (
                    <div key={tx.id} className="flex justify-between gap-2">
                      <span className="truncate">{tx.label}</span>
                      <span className="font-bold text-primary shrink-0">
                        {formatCurrency(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>

                {wrapped.yoyComparison && (
                  <div className="pt-2 border-t border-border/50 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">
                      YoY vs {wrapped.yoyComparison.prevYear}
                    </p>
                    <p>
                      Income: {wrapped.yoyComparison.incomeDeltaPct ?? 0}% • Expenses:{" "}
                      {wrapped.yoyComparison.expenseDeltaPct ?? 0}%
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
