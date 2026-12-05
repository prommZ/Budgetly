"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, orderBy, where } from "@/lib/firebase/firestore";
import { DEFAULT_ESSENTIAL_CATEGORIES, EXPENSE_CATEGORIES } from "@/lib/constants";
import { getISTLastNMonthsBounds, isWithinISTBounds } from "@/lib/date-utils";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { formatCurrency } from "@/lib/utils";
import { roundAmount } from "@/lib/money";
import { Expense, ExpenseCategory, GullakGoal, Income, SavingsGoal } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShieldCheck, Check, Calendar, TrendingUp } from "lucide-react";
import { addMonths, format } from "date-fns";

export default function EmergencyFundPage() {
  const { user, profile } = useAuthStore();
  const currentMonth = useCurrentISTMonth();
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [gullak, setGullak] = useState<GullakGoal | null>(null);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);

  const [selectedCategories, setSelectedCategories] = useState<ExpenseCategory[]>(
    () => profile?.preferences?.essentialCategories || DEFAULT_ESSENTIAL_CATEGORIES
  );
  const [coverageMonths, setCoverageMonths] = useState<number>(6);
  const [customMonths, setCustomMonths] = useState<string>("6");
  const [includeGullak, setIncludeGullak] = useState(true);
  const [includeEmergencyGoals, setIncludeEmergencyGoals] = useState(true);

  const threeMonthBounds = useMemo(
    () => getISTLastNMonthsBounds(3, currentMonth.start),
    [currentMonth.start]
  );

  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => {
        setExpenses(docs as Expense[]);
        setLoading(false);
      },
      [
        where("date", ">=", threeMonthBounds.startTimestamp),
        where("date", "<", threeMonthBounds.endTimestamp),
        orderBy("date", "desc"),
      ]
    );
    const u2 = onSnapshotListener(
      user.uid,
      "income",
      (docs) => setIncomes(docs as Income[]),
      [
        where("date", ">=", threeMonthBounds.startTimestamp),
        where("date", "<", threeMonthBounds.endTimestamp),
        orderBy("date", "desc"),
      ]
    );
    const u3 = onSnapshotListener(user.uid, "gullak_config", (docs) => {
      if (docs.length > 0) setGullak(docs[0] as GullakGoal);
    });
    const u4 = onSnapshotListener(user.uid, "savings_goals", (docs) =>
      setGoals(docs as SavingsGoal[])
    );

    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [user, threeMonthBounds]);

  const toggleCategory = (cat: ExpenseCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  // Average essential monthly expenses across months with recorded expenses (up to 3 months)
  const essentialMetrics = useMemo(() => {
    const essentialExpenses = expenses.filter(
      (e) =>
        selectedCategories.includes(e.category) &&
        isWithinISTBounds(e.date, threeMonthBounds.start, threeMonthBounds.endExclusive)
    );
    const activeMonthsWithData = Math.max(
      1,
      new Set(
        expenses.map((e) => {
          const d = e.date?.toDate ? e.date.toDate() : new Date();
          return `${d.getFullYear()}-${d.getMonth()}`;
        })
      ).size
    );
    const totalEssential = essentialExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const avgMonthlyEssential = roundAmount(totalEssential / activeMonthsWithData);

    const avgMonthlyIncome = roundAmount(
      incomes.reduce((s, i) => s + (Number(i.amount) || 0), 0) / activeMonthsWithData
    );
    const avgMonthlyTotalExp = roundAmount(
      expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) / activeMonthsWithData
    );

    return {
      avgMonthlyEssential,
      monthsObserved: activeMonthsWithData,
      avgMonthlySurplus: Math.max(0, roundAmount(avgMonthlyIncome - avgMonthlyTotalExp)),
    };
  }, [expenses, incomes, selectedCategories, threeMonthBounds]);

  const currentEmergencyFund = useMemo(() => {
    let total = 0;
    if (includeGullak) total += Number(gullak?.currentSavings || 0);
    if (includeEmergencyGoals) {
      total += goals
        .filter((g) => g.isEmergencyFund)
        .reduce((s, g) => s + (Number(g.currentSavedAmount) || 0), 0);
    }
    return roundAmount(total);
  }, [gullak, goals, includeGullak, includeEmergencyGoals]);

  const targetAmount = roundAmount(essentialMetrics.avgMonthlyEssential * coverageMonths);
  const remainingAmount = Math.max(0, roundAmount(targetAmount - currentEmergencyFund));
  const progressPct =
    targetAmount > 0
      ? Math.min(100, Math.round((currentEmergencyFund / targetAmount) * 1000) / 10)
      : currentEmergencyFund > 0
      ? 100
      : 0;

  const recommendedMonthly =
    remainingAmount > 0
      ? Math.max(
          1000,
          essentialMetrics.avgMonthlySurplus > 0
            ? Math.round(essentialMetrics.avgMonthlySurplus * 0.5)
            : Math.ceil(remainingAmount / 12)
        )
      : 0;

  const monthsToGoal =
    remainingAmount > 0 && recommendedMonthly > 0
      ? Math.ceil(remainingAmount / recommendedMonthly)
      : 0;
  const estimatedCompletionDate =
    monthsToGoal > 0 ? format(addMonths(new Date(), monthsToGoal), "MMMM yyyy") : "Funded";

  return (
    <>
      <PageHeader
        title="Emergency Fund Planner"
        description="Calculate your safety-net target from essential living expenses only and connect Gullak without double-counting."
      />

      {loading ? (
        <ListSkeleton rows={5} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 select-none">
            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Avg Essential Burn / Mo
              </span>
              <p className="text-2xl font-black text-foreground mt-1">
                {formatCurrency(essentialMetrics.avgMonthlyEssential)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                Based on {essentialMetrics.monthsObserved} active month(s)
              </span>
            </Card>

            <Card className="glass-card border-primary/25 p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Target ({coverageMonths} Months)
              </span>
              <p className="text-2xl font-black text-primary mt-1">
                {formatCurrency(targetAmount)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                Essential Monthly × {coverageMonths}
              </span>
            </Card>

            <Card className="glass-card border-emerald-500/25 p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Current Emergency Reserve
              </span>
              <p className="text-2xl font-black text-emerald-500 mt-1">
                {formatCurrency(currentEmergencyFund)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                {progressPct}% of target funded
              </span>
            </Card>

            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Remaining Gap
              </span>
              <p className="text-2xl font-black text-amber-500 mt-1">
                {formatCurrency(remainingAmount)}
              </p>
              <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                <Calendar className="h-3 w-3" /> Est. {estimatedCompletionDate}
              </span>
            </Card>
          </div>

          {/* Progress & Recommendation */}
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-500" />
                Safety-Net Progress & Funding Plan
              </CardTitle>
              <CardDescription className="text-xs">
                Excludes discretionary categories (shopping, entertainment, etc.) unless selected.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold">
                  <span>{progressPct}% Funded</span>
                  <span>
                    {formatCurrency(currentEmergencyFund)} / {formatCurrency(targetAmount)}
                  </span>
                </div>
                <Progress value={Math.min(100, progressPct)} className="h-3" />
              </div>

              <div className="p-4 rounded-xl border border-border bg-secondary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <TrendingUp className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <p className="font-bold">
                      Recommended Monthly Saving: {formatCurrency(recommendedMonthly)}
                    </p>
                    <p className="text-muted-foreground mt-0.5">
                      {remainingAmount === 0
                        ? "Congratulations! Your emergency fund meets your selected coverage target."
                        : `At ${formatCurrency(recommendedMonthly)}/month, you will reach ${coverageMonths} months of coverage in ${monthsToGoal} month(s) (${estimatedCompletionDate}).`}
                    </p>
                  </div>
                </div>
                <Badge variant="outline" className="text-xs shrink-0">
                  {essentialMetrics.avgMonthlyEssential > 0
                    ? `${(currentEmergencyFund / essentialMetrics.avgMonthlyEssential).toFixed(1)} mo covered`
                    : "No burn baseline"}
                </Badge>
              </div>
            </CardContent>
          </Card>

          {/* Controls: Coverage Months, Essential Categories, Connected Sources */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-sm">Coverage Duration & Connected Balances</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs">Target Coverage Months</Label>
                  <div className="flex flex-wrap gap-2">
                    {[3, 6, 9, 12].map((m) => (
                      <Button
                        key={m}
                        size="sm"
                        variant={coverageMonths === m ? "default" : "outline"}
                        onClick={() => {
                          setCoverageMonths(m);
                          setCustomMonths(String(m));
                        }}
                        className="rounded-xl text-xs"
                      >
                        {m} Months
                      </Button>
                    ))}
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="number"
                        min={1}
                        max={60}
                        value={customMonths}
                        onChange={(e) => {
                          setCustomMonths(e.target.value);
                          const val = Number.parseInt(e.target.value, 10);
                          if (Number.isFinite(val) && val > 0 && val <= 60) {
                            setCoverageMonths(val);
                          }
                        }}
                        className="w-20 h-8 text-xs"
                      />
                      <span className="text-xs text-muted-foreground">mo</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border/50 text-xs">
                  <Label className="text-xs">Include Reserve Sources (No Double Counting)</Label>
                  <label className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-secondary/20 cursor-pointer">
                    <span>Savings Gullak ({formatCurrency(gullak?.currentSavings || 0)})</span>
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={includeGullak}
                      onChange={(e) => setIncludeGullak(e.target.checked)}
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 rounded-xl border border-border bg-secondary/20 cursor-pointer">
                    <span>
                      Emergency-tagged Savings Goals (
                      {formatCurrency(
                        goals
                          .filter((g) => g.isEmergencyFund)
                          .reduce((s, g) => s + (Number(g.currentSavedAmount) || 0), 0)
                      )}
                      )
                    </span>
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={includeEmergencyGoals}
                      onChange={(e) => setIncludeEmergencyGoals(e.target.checked)}
                    />
                  </label>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-sm">Essential Expense Categories</CardTitle>
                <CardDescription className="text-xs">
                  Select which categories represent true essential living expenses.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {EXPENSE_CATEGORIES.map((cat) => {
                  const active = selectedCategories.includes(cat.value);
                  return (
                    <Button
                      key={cat.value}
                      size="sm"
                      variant={active ? "default" : "outline"}
                      onClick={() => toggleCategory(cat.value)}
                      className="rounded-xl text-xs gap-1.5"
                    >
                      <span>{cat.icon}</span>
                      <span>{cat.label}</span>
                      {active && <Check className="h-3 w-3" />}
                    </Button>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
