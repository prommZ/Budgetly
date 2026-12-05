"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { getCollectionAmountSum, onSnapshotListener } from "@/lib/firebase/firestore";
import { computeCashflowForecast } from "@/lib/forecasting";
import { formatCurrency } from "@/lib/utils";
import { BillReminder, Expense, GullakGoal, Income, Subscription, Wallet } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { AlertTriangle, Info, LineChart as LineChartIcon, SlidersHorizontal } from "lucide-react";

export default function ForecastPage() {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [bills, setBills] = useState<BillReminder[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [gullak, setGullak] = useState<GullakGoal | null>(null);
  const [lifetimeCash, setLifetimeCash] = useState<number>(0);

  // User-provided forecast assumptions
  const [incomeOverride, setIncomeOverride] = useState<string>("");
  const [expenseAdjustmentPct, setExpenseAdjustmentPct] = useState<string>("0");
  const [selectedScenario, setSelectedScenario] = useState<
    "conservative" | "normal" | "optimistic"
  >("normal");

  useEffect(() => {
    if (!user) return;
    const unsubs = [
      onSnapshotListener(user.uid, "expenses", (d) => {
        setExpenses(d as Expense[]);
        setLoading(false);
      }),
      onSnapshotListener(user.uid, "income", (d) => setIncomes(d as Income[])),
      onSnapshotListener(user.uid, "bills", (d) => setBills(d as BillReminder[])),
      onSnapshotListener(user.uid, "subscriptions", (d) => setSubscriptions(d as Subscription[])),
      onSnapshotListener(user.uid, "wallets", (d) => setWallets(d as Wallet[])),
      onSnapshotListener(user.uid, "gullak_config", (d) => {
        if (d.length > 0) setGullak(d[0] as GullakGoal);
      }),
    ];

    Promise.all([
      getCollectionAmountSum(user.uid, "income"),
      getCollectionAmountSum(user.uid, "expenses"),
    ]).then(([inc, exp]) => {
      if (inc !== null && exp !== null) {
        setLifetimeCash(Math.max(0, inc - exp));
      }
    });

    return () => unsubs.forEach((u) => u());
  }, [user]);

  const currentLiquidBalance = useMemo(() => {
    const activeWallets = wallets.filter((w) => !w.isArchived && w.type !== "credit_card");
    const walletSum =
      activeWallets.length > 0
        ? activeWallets.reduce((s, w) => s + (Number(w.currentBalance) || 0), 0)
        : lifetimeCash;
    return walletSum + (gullak?.currentSavings || 0);
  }, [wallets, lifetimeCash, gullak]);

  const forecast = useMemo(
    () =>
      computeCashflowForecast({
        expenses,
        incomes,
        bills,
        subscriptions,
        currentLiquidBalance,
        userAssumptions: {
          monthlyIncomeOverride: incomeOverride ? Number(incomeOverride) : null,
          monthlyExpenseAdjustmentPct: Number(expenseAdjustmentPct || 0),
        },
      }),
    [
      expenses,
      incomes,
      bills,
      subscriptions,
      currentLiquidBalance,
      incomeOverride,
      expenseAdjustmentPct,
    ]
  );

  const activeScenario =
    forecast.scenarios.find((s) => s.name === selectedScenario) || forecast.scenarios[0];

  return (
    <>
      <PageHeader
        title="Future Cashflow Predictor"
        description="Estimate month-end balance, 3-month savings trajectory, and upcoming obligations across conservative, normal, and optimistic scenarios."
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : !forecast.hasSufficientHistory ? (
        <Card className="glass-card border-amber-500/30 bg-amber-500/5 p-6">
          <div className="flex items-start gap-3">
            <Info className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-sm text-amber-500">Insufficient Historical Data</p>
              <p className="text-muted-foreground">{forecast.missingDataMessage}</p>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Disclaimer Banner */}
          <div className="p-3 rounded-xl border border-border bg-secondary/20 text-[11px] text-muted-foreground flex items-center gap-2">
            <Info className="h-4 w-4 text-primary shrink-0" />
            <span>{forecast.disclaimer}</span>
          </div>

          {/* Actual vs Estimated Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 select-none">
            <Card className="glass-card border-border p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                  Current Liquid + Savings
                </span>
                <Badge variant="outline" className="text-[9px] text-emerald-500 border-emerald-500/30">
                  Actual
                </Badge>
              </div>
              <p className="text-xl font-black text-emerald-500 mt-1">
                {formatCurrency(forecast.actualLiquidBalance)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                This month: +{formatCurrency(forecast.actualThisMonthIncome)} / -
                {formatCurrency(forecast.actualThisMonthExpenses)}
              </span>
            </Card>

            <Card className="glass-card border-border p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                  Expected Month-End Balance
                </span>
                <Badge variant="outline" className="text-[9px] text-amber-500 border-amber-500/30">
                  Estimated
                </Badge>
              </div>
              <p
                className={`text-xl font-black mt-1 ${
                  (activeScenario?.expectedMonthEndBalance || 0) >= 0
                    ? "text-foreground"
                    : "text-destructive"
                }`}
              >
                {formatCurrency(activeScenario?.expectedMonthEndBalance || 0)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                Upcoming bills & renewals: {formatCurrency(forecast.upcomingObligationsTotal)}
              </span>
            </Card>

            <Card className="glass-card border-border p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                  Expected Monthly Savings
                </span>
                <Badge variant="outline" className="text-[9px] text-amber-500 border-amber-500/30">
                  Estimated
                </Badge>
              </div>
              <p
                className={`text-xl font-black mt-1 ${
                  (activeScenario?.expectedMonthlySavings || 0) >= 0
                    ? "text-emerald-500"
                    : "text-destructive"
                }`}
              >
                {formatCurrency(activeScenario?.expectedMonthlySavings || 0)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                Income {formatCurrency(activeScenario?.expectedMonthlyIncome || 0)} − Exp{" "}
                {formatCurrency(activeScenario?.expectedMonthlyExpenses || 0)}
              </span>
            </Card>

            <Card className="glass-card border-primary/25 p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                  3-Month Projected Savings
                </span>
                <Badge variant="outline" className="text-[9px] text-primary border-primary/30">
                  Estimated
                </Badge>
              </div>
              <p className="text-xl font-black text-primary mt-1">
                {formatCurrency(activeScenario?.threeMonthSavings || 0)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                Based on {forecast.monthsOfHistory} month(s) of data
              </span>
            </Card>
          </div>

          {/* Shortfall Warning */}
          {activeScenario?.shortfallDetected && (
            <Card className="glass-card border-red-500/30 bg-red-500/5 p-4">
              <div className="flex items-start gap-2.5 text-xs text-red-400">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">Potential Cash Shortfall Warning ({activeScenario.label})</p>
                  {activeScenario.shortfallNotes.map((n, i) => (
                    <p key={i}>• {n}</p>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {/* Scenario Selector + User Assumptions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-sm flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-primary" />
                  Scenario & Assumptions
                </CardTitle>
                <CardDescription className="text-xs">
                  Clearly separated user-provided assumptions without modifying real records.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Scenario Mode</Label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {forecast.scenarios.map((sc) => (
                      <button
                        key={sc.name}
                        type="button"
                        onClick={() => setSelectedScenario(sc.name)}
                        className={`p-2 rounded-xl border text-[11px] font-semibold transition-all ${
                          selectedScenario === sc.name
                            ? "bg-primary text-white border-primary"
                            : "bg-card border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {sc.name === "normal" ? "Normal" : sc.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Assumed Monthly Income Override (Optional)</Label>
                  <Input
                    type="number"
                    step="any"
                    placeholder="Leave blank to use historical/actual"
                    value={incomeOverride}
                    onChange={(e) => setIncomeOverride(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Assumed Monthly Expense Change ({expenseAdjustmentPct}%)
                  </Label>
                  <Input
                    type="range"
                    min={-40}
                    max={40}
                    step={5}
                    value={expenseAdjustmentPct}
                    onChange={(e) => setExpenseAdjustmentPct(e.target.value)}
                    className="accent-primary"
                  />
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card border-border lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-sm flex items-center gap-2">
                  <LineChartIcon className="h-4 w-4 text-primary" />
                  3-Month Balance & Cumulative Savings Forecast ({activeScenario?.label})
                </CardTitle>
                <CardDescription className="text-xs">
                  Estimated trajectory across the next 3 calendar months.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-[260px]">
                <ResponsiveContainer width="100%" height={250}>
                  <AreaChart
                    data={activeScenario?.projectedMonths || []}
                    margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(v: any) => formatCurrency(Number(v || 0))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Area
                      type="monotone"
                      dataKey="projectedBalance"
                      name="Projected Balance"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.15}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="projectedSavings"
                      name="Cumulative Savings"
                      stroke="#ff5b8a"
                      fill="#ff5b8a"
                      fillOpacity={0.15}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
