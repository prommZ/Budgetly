"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { addDocument, deleteDocument, onSnapshotListener, orderBy, where } from "@/lib/firebase/firestore";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { getISTLastNMonthsBounds, getISTMonthKeyFromDate } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/utils";
import { roundAmount } from "@/lib/money";
import { Expense, FinancialScenario, GullakGoal, Income } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { RotateCcw, Save, Sliders, Trash2 } from "lucide-react";
import { toast } from "sonner";

type ScenarioType = FinancialScenario["scenarioType"];

export default function WhatIfSimulatorPage() {
  const { user } = useAuthStore();
  const currentMonth = useCurrentISTMonth();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [gullak, setGullak] = useState<GullakGoal | null>(null);
  const [savedScenarios, setSavedScenarios] = useState<FinancialScenario[]>([]);

  const [scenarioType, setScenarioType] = useState<ScenarioType>("monthly_savings");
  const [scenarioName, setScenarioName] = useState("");
  const [monthlySaveAmount, setMonthlySaveAmount] = useState(5000);
  const [salaryRaisePct, setSalaryRaisePct] = useState(20);
  const [newEmiAmount, setNewEmiAmount] = useState(10000);
  const [purchaseCost, setPurchaseCost] = useState(60000);
  const [foodReductionPct, setFoodReductionPct] = useState(20);
  const [emergencyTarget, setEmergencyTarget] = useState(150000);
  const [horizonMonths, setHorizonMonths] = useState(12);

  const threeMonthBounds = useMemo(
    () => getISTLastNMonthsBounds(3, currentMonth.start),
    [currentMonth.start]
  );

  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshotListener(
      user.uid,
      "expenses",
      (d) => setExpenses(d as Expense[]),
      [where("date", ">=", threeMonthBounds.startTimestamp), where("date", "<", threeMonthBounds.endTimestamp)]
    );
    const u2 = onSnapshotListener(
      user.uid,
      "income",
      (d) => setIncomes(d as Income[]),
      [where("date", ">=", threeMonthBounds.startTimestamp), where("date", "<", threeMonthBounds.endTimestamp)]
    );
    const u3 = onSnapshotListener(user.uid, "gullak_config", (d) => {
      if (d.length > 0) setGullak(d[0] as GullakGoal);
    });
    const u4 = onSnapshotListener(
      user.uid,
      "financial_scenarios",
      (d) => setSavedScenarios(d as FinancialScenario[]),
      [orderBy("createdAt", "desc")]
    );
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [user, threeMonthBounds]);

  const actualBaseline = useMemo(() => {
    const months = Math.max(
      1,
      new Set(
        [...expenses, ...incomes]
          .map((x) => getISTMonthKeyFromDate(x.date))
          .filter((k): k is string => Boolean(k))
      ).size
    );
    const avgInc = roundAmount(incomes.reduce((s, i) => s + (Number(i.amount) || 0), 0) / months);
    const avgExp = roundAmount(expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) / months);
    const avgFood = roundAmount(
      expenses
        .filter((e) => e.category === "food")
        .reduce((s, e) => s + (Number(e.amount) || 0), 0) / months
    );
    return {
      monthlyIncome: avgInc,
      monthlyExpenses: avgExp,
      monthlySavings: roundAmount(avgInc - avgExp),
      monthlyFood: avgFood,
      currentSavings: gullak?.currentSavings || 0,
    };
  }, [expenses, incomes, gullak]);

  const simulation = useMemo(() => {
    let simIncome = actualBaseline.monthlyIncome;
    let simExpenses = actualBaseline.monthlyExpenses;
    let simMonthlySavings = actualBaseline.monthlySavings;
    let headline = "";
    let detail = "";

    if (scenarioType === "monthly_savings") {
      simMonthlySavings = actualBaseline.monthlySavings + monthlySaveAmount;
      const accumulated = roundAmount(monthlySaveAmount * horizonMonths);
      headline = `Accumulate ${formatCurrency(accumulated)} in ${horizonMonths} months`;
      detail = `Saving ${formatCurrency(monthlySaveAmount)}/month adds ${formatCurrency(accumulated)} on top of your baseline cashflow.`;
    } else if (scenarioType === "salary_increase") {
      simIncome = roundAmount(actualBaseline.monthlyIncome * (1 + salaryRaisePct / 100));
      simMonthlySavings = roundAmount(simIncome - simExpenses);
      headline = `New Monthly Surplus: ${formatCurrency(simMonthlySavings)}`;
      detail = `A ${salaryRaisePct}% income rise increases monthly income from ${formatCurrency(actualBaseline.monthlyIncome)} to ${formatCurrency(simIncome)}.`;
    } else if (scenarioType === "new_emi") {
      simExpenses = roundAmount(actualBaseline.monthlyExpenses + newEmiAmount);
      simMonthlySavings = roundAmount(simIncome - simExpenses);
      headline = `Remaining Monthly Cashflow: ${formatCurrency(simMonthlySavings)}`;
      detail =
        simMonthlySavings >= 0
          ? `After a ${formatCurrency(newEmiAmount)} EMI, you retain ${formatCurrency(simMonthlySavings)}/month.`
          : `Warning: A ${formatCurrency(newEmiAmount)} EMI creates a monthly deficit of ${formatCurrency(Math.abs(simMonthlySavings))}.`;
    } else if (scenarioType === "large_purchase") {
      const cashAfter = actualBaseline.currentSavings - purchaseCost;
      const monthsToRecover =
        actualBaseline.monthlySavings > 0
          ? Math.ceil(purchaseCost / actualBaseline.monthlySavings)
          : null;
      headline =
        cashAfter >= 0
          ? `Affordable from Savings (${formatCurrency(cashAfter)} left)`
          : `Short by ${formatCurrency(Math.abs(cashAfter))} in Liquid Savings`;
      detail = monthsToRecover
        ? `At your current monthly savings rate (${formatCurrency(actualBaseline.monthlySavings)}/mo), rebuilding ${formatCurrency(purchaseCost)} takes ~${monthsToRecover} month(s).`
        : "Your current baseline monthly savings is zero or negative; consider saving in installments first.";
    } else if (scenarioType === "expense_reduction") {
      const savedPerMonth = roundAmount((actualBaseline.monthlyFood * foodReductionPct) / 100);
      simExpenses = roundAmount(actualBaseline.monthlyExpenses - savedPerMonth);
      simMonthlySavings = roundAmount(simIncome - simExpenses);
      headline = `Extra ${formatCurrency(savedPerMonth)}/mo Saved`;
      detail = `Reducing food spending by ${foodReductionPct}% saves ${formatCurrency(savedPerMonth * horizonMonths)} over ${horizonMonths} months.`;
    } else {
      // emergency_fund
      const gap = Math.max(0, emergencyTarget - actualBaseline.currentSavings);
      const rate = Math.max(0, monthlySaveAmount);
      const monthsNeeded = rate > 0 ? Math.ceil(gap / rate) : null;
      headline =
        gap === 0
          ? "Emergency Target Already Funded!"
          : monthsNeeded
          ? `${monthsNeeded} Months to Reach ${formatCurrency(emergencyTarget)}`
          : "Increase monthly contribution to estimate timeline";
      detail = `Gap of ${formatCurrency(gap)} above your current ${formatCurrency(actualBaseline.currentSavings)} reserve.`;
    }

    const projectionChart = Array.from({ length: Math.min(24, horizonMonths) }).map((_, i) => {
      const m = i + 1;
      const actualCumulative = roundAmount(
        actualBaseline.currentSavings + actualBaseline.monthlySavings * m
      );
      const simCumulative = roundAmount(
        actualBaseline.currentSavings +
          (scenarioType === "large_purchase" ? -purchaseCost : 0) +
          simMonthlySavings * m
      );
      return {
        month: `M${m}`,
        ActualBaseline: actualCumulative,
        SimulatedOutcome: simCumulative,
      };
    });

    return {
      simIncome,
      simExpenses,
      simMonthlySavings,
      headline,
      detail,
      projected12MonthBalance:
        projectionChart[Math.min(11, projectionChart.length - 1)]?.SimulatedOutcome || 0,
      projectionChart,
    };
  }, [
    actualBaseline,
    scenarioType,
    monthlySaveAmount,
    salaryRaisePct,
    newEmiAmount,
    purchaseCost,
    foodReductionPct,
    emergencyTarget,
    horizonMonths,
  ]);

  const handleReset = () => {
    setMonthlySaveAmount(5000);
    setSalaryRaisePct(20);
    setNewEmiAmount(10000);
    setPurchaseCost(60000);
    setFoodReductionPct(20);
    setEmergencyTarget(150000);
    setHorizonMonths(12);
    toast.info("Simulation inputs reset");
  };

  const handleSaveScenario = async () => {
    if (!user) return;
    try {
      await addDocument(user.uid, "financial_scenarios", {
        userId: user.uid,
        name: scenarioName.trim() || `${scenarioType.replace("_", " ")} (${horizonMonths}m)`,
        scenarioType,
        inputs: {
          monthlySaveAmount,
          salaryRaisePct,
          newEmiAmount,
          purchaseCost,
          foodReductionPct,
          emergencyTarget,
          horizonMonths,
        },
        projectedMonthlySavings: simulation.simMonthlySavings,
        projected12MonthBalance: simulation.projected12MonthBalance,
      });
      setScenarioName("");
      toast.success("Scenario saved (actual ledger untouched)");
    } catch {
      toast.error("Failed to save scenario");
    }
  };

  return (
    <>
      <PageHeader
        title="What-If Financial Calculator"
        description="Simulate salary raises, new EMIs, major purchases, and savings habits safely without modifying any real transactions."
        action={
          <Button variant="outline" onClick={handleReset} className="rounded-xl text-xs">
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset Simulation
          </Button>
        }
      />

      <div className="space-y-6">
        {/* Scenario Picker */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "monthly_savings", label: "Monthly Savings" },
              { id: "salary_increase", label: "Salary Increase" },
              { id: "new_emi", label: "New EMI Impact" },
              { id: "large_purchase", label: "Large Purchase" },
              { id: "expense_reduction", label: "Expense Reduction" },
              { id: "emergency_fund", label: "Emergency Fund Timeline" },
            ] as const
          ).map((item) => (
            <Button
              key={item.id}
              size="sm"
              variant={scenarioType === item.id ? "default" : "outline"}
              onClick={() => setScenarioType(item.id)}
              className="rounded-xl text-xs"
            >
              {item.label}
            </Button>
          ))}
        </div>

        {/* Actual vs Simulated Comparison */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Sliders className="h-4 w-4 text-primary" />
                Simulation Controls
              </CardTitle>
              <CardDescription className="text-xs">
                Actual baseline: {formatCurrency(actualBaseline.monthlyIncome)}/mo income,{" "}
                {formatCurrency(actualBaseline.monthlyExpenses)}/mo expenses.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {(scenarioType === "monthly_savings" || scenarioType === "emergency_fund") && (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Monthly Savings Addition: {formatCurrency(monthlySaveAmount)}
                  </Label>
                  <Input
                    type="range"
                    min={500}
                    max={100000}
                    step={500}
                    value={monthlySaveAmount}
                    onChange={(e) => setMonthlySaveAmount(Number(e.target.value))}
                  />
                  <Input
                    type="number"
                    value={monthlySaveAmount}
                    onChange={(e) => setMonthlySaveAmount(Number(e.target.value) || 0)}
                    className="h-8 text-xs"
                  />
                </div>
              )}

              {scenarioType === "salary_increase" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Salary Increase: {salaryRaisePct}%</Label>
                  <Input
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={salaryRaisePct}
                    onChange={(e) => setSalaryRaisePct(Number(e.target.value))}
                  />
                </div>
              )}

              {scenarioType === "new_emi" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">New Monthly EMI: {formatCurrency(newEmiAmount)}</Label>
                  <Input
                    type="range"
                    min={1000}
                    max={100000}
                    step={1000}
                    value={newEmiAmount}
                    onChange={(e) => setNewEmiAmount(Number(e.target.value))}
                  />
                  <Input
                    type="number"
                    value={newEmiAmount}
                    onChange={(e) => setNewEmiAmount(Number(e.target.value) || 0)}
                    className="h-8 text-xs"
                  />
                </div>
              )}

              {scenarioType === "large_purchase" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Purchase Price: {formatCurrency(purchaseCost)}</Label>
                  <Input
                    type="range"
                    min={5000}
                    max={500000}
                    step={5000}
                    value={purchaseCost}
                    onChange={(e) => setPurchaseCost(Number(e.target.value))}
                  />
                  <Input
                    type="number"
                    value={purchaseCost}
                    onChange={(e) => setPurchaseCost(Number(e.target.value) || 0)}
                    className="h-8 text-xs"
                  />
                </div>
              )}

              {scenarioType === "expense_reduction" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Food Expense Reduction: {foodReductionPct}% (of {formatCurrency(actualBaseline.monthlyFood)}/mo)
                  </Label>
                  <Input
                    type="range"
                    min={5}
                    max={80}
                    step={5}
                    value={foodReductionPct}
                    onChange={(e) => setFoodReductionPct(Number(e.target.value))}
                  />
                </div>
              )}

              {scenarioType === "emergency_fund" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Emergency Target: {formatCurrency(emergencyTarget)}</Label>
                  <Input
                    type="number"
                    value={emergencyTarget}
                    onChange={(e) => setEmergencyTarget(Number(e.target.value) || 0)}
                    className="h-8 text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs">Projection Horizon: {horizonMonths} Months</Label>
                <Input
                  type="range"
                  min={3}
                  max={24}
                  step={3}
                  value={horizonMonths}
                  onChange={(e) => setHorizonMonths(Number(e.target.value))}
                />
              </div>

              <div className="pt-2 border-t border-border/50 space-y-2">
                <Input
                  placeholder="Scenario label (optional)"
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  className="h-8 text-xs"
                />
                <Button onClick={handleSaveScenario} className="w-full h-9 text-xs rounded-xl">
                  <Save className="mr-1.5 h-3.5 w-3.5" /> Save Scenario
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card border-border lg:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <CardTitle className="text-base text-primary">{simulation.headline}</CardTitle>
                  <CardDescription className="text-xs">{simulation.detail}</CardDescription>
                </div>
                <Badge variant="outline" className="text-[10px]">
                  Simulated • Non-destructive
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl border border-border bg-card/50">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">
                    Actual Monthly Savings
                  </span>
                  <span className="text-lg font-bold">
                    {formatCurrency(actualBaseline.monthlySavings)}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-primary/30 bg-primary/5">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">
                    Simulated Monthly Savings
                  </span>
                  <span className="text-lg font-bold text-primary">
                    {formatCurrency(simulation.simMonthlySavings)}
                  </span>
                </div>
              </div>

              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={simulation.projectionChart}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(v: any) => formatCurrency(Number(v || 0))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="ActualBaseline" name="Actual Baseline" fill="#6b7280" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="SimulatedOutcome" name="Simulated Outcome" fill="#ff5b8a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Saved Scenarios */}
        {savedScenarios.length > 0 && (
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm">Saved Scenarios</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border/60 p-0">
              {savedScenarios.map((sc) => (
                <div key={sc.id} className="px-6 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold">{sc.name}</p>
                    <p className="text-[10px] text-muted-foreground capitalize">
                      {sc.scenarioType.replace("_", " ")} • Projected Monthly Savings:{" "}
                      {formatCurrency(sc.projectedMonthlySavings)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-primary">
                      12M: {formatCurrency(sc.projected12MonthBalance)}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      onClick={() => user && deleteDocument(user.uid, "financial_scenarios", sc.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
