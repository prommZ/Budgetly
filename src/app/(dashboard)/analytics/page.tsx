"use client";

import { useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener } from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { Expense, Income } from "@/types";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { PageHeader } from "@/components/shared/page-header";
import { ChartSkeleton } from "@/components/shared/loading-skeleton";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  BarChart,
  Bar,
} from "recharts";
import { format, subMonths, eachMonthOfInterval } from "date-fns";
import { TrendingDown, PiggyBank, Award, Lightbulb } from "lucide-react";

export default function AnalyticsPage() {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);

  // Prevent SSR chart mismatch errors
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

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
        setLoading(false);
      }
    );

    return () => {
      unsubExpenses();
      unsubIncomes();
    };
  }, [user]);

  // Calculations
  const totalIncome = incomes.reduce((sum, item) => sum + item.amount, 0);
  const totalExpense = expenses.reduce((sum, item) => sum + item.amount, 0);
  const totalSavings = Math.max(0, totalIncome - totalExpense);
  const savingsRate = totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 100) : 0;

  // 1. Expense Category Distribution Chart (Pie)
  const categoryChartData = EXPENSE_CATEGORIES.map((cat) => {
    const total = expenses
      .filter((e) => e.category === cat.value)
      .reduce((sum, e) => sum + e.amount, 0);
    return {
      name: cat.label,
      value: total,
      color: cat.color,
    };
  }).filter((item) => item.value > 0);

  // 2. Trend Area Chart (monthly totals over the last 6 months)
  const getLast6MonthsData = () => {
    const today = new Date();
    const start = subMonths(today, 5);
    const months = eachMonthOfInterval({ start, end: today });

    return months.map((month) => {
      const monthStr = format(month, "yyyy-MM");
      const label = format(month, "MMM yyyy");

      const monthlyExp = expenses
        .filter((e) => format(e.date.toDate(), "yyyy-MM") === monthStr)
        .reduce((sum, e) => sum + e.amount, 0);

      const monthlyInc = incomes
        .filter((i) => format(i.date.toDate(), "yyyy-MM") === monthStr)
        .reduce((sum, i) => sum + i.amount, 0);

      return {
        name: label,
        income: monthlyInc,
        expense: monthlyExp,
      };
    });
  };

  const trendData = getLast6MonthsData();

  // 3. Category Bar Chart Details
  const barChartData = categoryChartData;

  // ─── Smart Financial Insights calculations ─────────────
  // Top Category
  const topCategoryItem = [...categoryChartData].sort((a, b) => b.value - a.value)[0];
  const topCategory = topCategoryItem ? `${topCategoryItem.name} (${formatCurrency(topCategoryItem.value)})` : "No data";

  // Highest Expense Day
  const getHighestExpenseDay = () => {
    if (expenses.length === 0) return "No data";
    const dayTotals = expenses.reduce((acc, exp) => {
      const dayStr = format(exp.date.toDate(), "yyyy-MM-dd");
      acc[dayStr] = (acc[dayStr] || 0) + exp.amount;
      return acc;
    }, {} as Record<string, number>);

    const highestDay = Object.keys(dayTotals).sort((a, b) => dayTotals[b] - dayTotals[a])[0];
    return highestDay ? `${format(new Date(highestDay), "MMMM d, yyyy")} (${formatCurrency(dayTotals[highestDay])})` : "No data";
  };

  // Average Daily Expense
  const getAverageDailyExpense = () => {
    if (expenses.length === 0) return 0;
    const dates = expenses.map((e) => format(e.date.toDate(), "yyyy-MM-dd"));
    const uniqueDaysCount = new Set(dates).size || 1;
    return Math.round(totalExpense / uniqueDaysCount);
  };


  return (
    <>
      {/* Page Header */}
      <PageHeader
        title="Analytics"
        description="Visualize expense trends, income correlations, and category distributions."
      />

      {loading || !mounted ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <ChartSkeleton />
          <ChartSkeleton />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Insights Overview Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 select-none">
            <Card className="glass-card border-border hover:border-violet-500/20 transition-all">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                <span className="text-xs font-semibold text-muted-foreground uppercase">Top Spender</span>
                <Award className="h-4 w-4 text-violet-500" />
              </CardHeader>
              <CardContent>
                <div className="text-sm font-bold tracking-tight text-foreground truncate mt-1">
                  {topCategory}
                </div>
                <span className="text-[10px] text-muted-foreground mt-1.5 block">Highest category spend</span>
              </CardContent>
            </Card>

            <Card className="glass-card border-border hover:border-primary/20 transition-all">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                <span className="text-xs font-semibold text-muted-foreground uppercase">Highest Single Day</span>
                <TrendingDown className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-sm font-bold tracking-tight text-foreground truncate mt-1">
                  {getHighestExpenseDay()}
                </div>
                <span className="text-[10px] text-muted-foreground mt-1.5 block">Peak expense day</span>
              </CardContent>
            </Card>

            <Card className="glass-card border-border hover:border-sky-500/20 transition-all">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                <span className="text-xs font-semibold text-muted-foreground uppercase">Daily Avg Spends</span>
                <Lightbulb className="h-4 w-4 text-sky-500" />
              </CardHeader>
              <CardContent>
                <div className="text-sm font-bold tracking-tight text-foreground mt-1">
                  {formatCurrency(getAverageDailyExpense())}
                </div>
                <span className="text-[10px] text-muted-foreground mt-1.5 block">Daily spending rate</span>
              </CardContent>
            </Card>

            <Card className="glass-card border-border hover:border-emerald-500/20 transition-all">
              <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
                <span className="text-xs font-semibold text-muted-foreground uppercase">Savings Rate</span>
                <PiggyBank className="h-4 w-4 text-emerald-500" />
              </CardHeader>
              <CardContent>
                <div className="text-sm font-bold tracking-tight text-emerald-500 mt-1">
                  {savingsRate}%
                </div>
                <span className="text-[10px] text-muted-foreground mt-1.5 block">Percentage of income saved</span>
              </CardContent>
            </Card>
          </div>

          {/* Charts Row 1: Pie and Bar charts for Category Dist */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Category Pie Chart */}
            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-sm">Expense Categories</CardTitle>
                <CardDescription className="text-xs">Category distribution in percentages.</CardDescription>
              </CardHeader>
              <CardContent className="h-[280px]">
                {categoryChartData.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-xs text-muted-foreground">
                    No expense data to display
                  </div>
                ) : (
                  <div className="relative w-full h-[280px]">
                    <ResponsiveContainer width="100%" height="100%" minHeight={280}>
                      <PieChart>
                        <Pie
                          data={categoryChartData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          paddingAngle={4}
                          dataKey="value"
                        >
                          {categoryChartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: 10 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Category Bar Chart */}
            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-sm">Category Volumes</CardTitle>
                <CardDescription className="text-xs">Spend volumes compared side by side.</CardDescription>
              </CardHeader>
              <CardContent className="h-[280px]">
                {barChartData.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-xs text-muted-foreground">
                    No expense data to display
                  </div>
                ) : (
                  <div className="relative w-full h-[280px]">
                    <ResponsiveContainer width="100%" height="100%" minHeight={280}>
                      <BarChart data={barChartData} margin={{ left: -10, right: 10, top: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                          {barChartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Charts Row 2: Inflow vs Outflow over time */}
          <div className="grid grid-cols-1 gap-6">
            {/* Area trend graph */}
            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-sm">Financial Trends</CardTitle>
                <CardDescription className="text-xs">Income vs Expense trends over the last 6 months.</CardDescription>
              </CardHeader>
              <CardContent className="h-[300px]">
                <div className="relative w-full h-[300px]">
                  <ResponsiveContainer width="100%" height="100%" minHeight={300}>
                    <AreaChart data={trendData} margin={{ left: -10, right: 10, top: 10 }}>
                      <defs>
                        <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.2}/>
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                        </linearGradient>
                        <linearGradient id="colorExpense" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#ff5b8a" stopOpacity={0.2}/>
                          <stop offset="95%" stopColor="#ff5b8a" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                      <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: 11 }} />
                      <Area type="monotone" dataKey="income" stroke="#10b981" fillOpacity={1} fill="url(#colorIncome)" name="Income" />
                      <Area type="monotone" dataKey="expense" stroke="#ff5b8a" fillOpacity={1} fill="url(#colorExpense)" name="Expense" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
