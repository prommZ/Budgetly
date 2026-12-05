"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import {
  addDocument,
  deleteDocument,
  getCollectionAmountSum,
  onSnapshotListener,
  orderBy,
  setDocument,
  Timestamp,
} from "@/lib/firebase/firestore";
import { calculateNetWorthBreakdown } from "@/lib/net-worth";
import { useCurrentISTMonth } from "@/hooks/use-current-month";
import { formatMonthKeyLabel } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/utils";
import {
  Asset,
  Debt,
  FinancialSnapshot,
  GullakGoal,
  Lend,
  ManualNetWorthItem,
  SavingsGoal,
  Wallet,
} from "@/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { Camera, Plus, Trash2, TrendingUp, TrendingDown, Shield, Loader2 } from "lucide-react";
import { toast } from "sonner";

export function NetWorthTracker({ assets }: { assets: Asset[] }) {
  const { user } = useAuthStore();
  const currentMonth = useCurrentISTMonth();
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [lends, setLends] = useState<Lend[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [gullak, setGullak] = useState<GullakGoal | null>(null);
  const [manualItems, setManualItems] = useState<ManualNetWorthItem[]>([]);
  const [snapshots, setSnapshots] = useState<FinancialSnapshot[]>([]);
  const [lifetimeCashFallback, setLifetimeCashFallback] = useState(0);
  const [savingSnapshot, setSavingSnapshot] = useState(false);

  // Add manual asset/liability modal
  const [modalOpen, setModalOpen] = useState(false);
  const [itemKind, setItemKind] = useState<"asset" | "liability">("asset");
  const [itemName, setItemName] = useState("");
  const [itemCategory, setItemCategory] = useState("Fixed Deposit");
  const [itemAmount, setItemAmount] = useState("");
  const [submittingItem, setSubmittingItem] = useState(false);

  useEffect(() => {
    if (!user) return;
    const unsubs = [
      onSnapshotListener(user.uid, "wallets", (d) => setWallets(d as Wallet[])),
      onSnapshotListener(user.uid, "debts", (d) => setDebts(d as Debt[])),
      onSnapshotListener(user.uid, "lends", (d) => setLends(d as Lend[])),
      onSnapshotListener(user.uid, "savings_goals", (d) => setGoals(d as SavingsGoal[])),
      onSnapshotListener(user.uid, "gullak_config", (d) => {
        if (d.length > 0) setGullak(d[0] as GullakGoal);
      }),
      onSnapshotListener(user.uid, "net_worth_items", (d) =>
        setManualItems(d as ManualNetWorthItem[])
      ),
      onSnapshotListener(
        user.uid,
        "financial_snapshots",
        (d) => setSnapshots(d as FinancialSnapshot[]),
        [orderBy("month", "asc")]
      ),
    ];

    Promise.all([
      getCollectionAmountSum(user.uid, "income"),
      getCollectionAmountSum(user.uid, "expenses"),
    ]).then(([inc, exp]) => {
      if (inc !== null && exp !== null) {
        setLifetimeCashFallback(Math.max(0, inc - exp));
      }
    });

    return () => unsubs.forEach((u) => u());
  }, [user]);

  const breakdown = useMemo(
    () =>
      calculateNetWorthBreakdown({
        wallets,
        lifetimeCashFallback,
        gullakBalance: gullak?.currentSavings || 0,
        goals,
        assets,
        debts,
        lends,
        manualItems,
      }),
    [wallets, lifetimeCashFallback, gullak, goals, assets, debts, lends, manualItems]
  );

  const sortedSnapshots = useMemo(
    () => [...snapshots].sort((a, b) => a.month.localeCompare(b.month)),
    [snapshots]
  );

  const previousSnapshot = useMemo(() => {
    const prior = sortedSnapshots.filter((s) => s.month < currentMonth.monthKey);
    return prior.length > 0 ? prior[prior.length - 1] : null;
  }, [sortedSnapshots, currentMonth.monthKey]);

  const netWorthDelta = previousSnapshot
    ? breakdown.netWorth - previousSnapshot.netWorth
    : null;

  const chartData = useMemo(() => {
    const points = sortedSnapshots.map((s) => ({
      month: formatMonthKeyLabel(s.month),
      NetWorth: s.netWorth,
      Assets: s.totalAssets,
      Liabilities: s.totalLiabilities,
    }));
    const hasCurrent = sortedSnapshots.some((s) => s.month === currentMonth.monthKey);
    if (!hasCurrent) {
      points.push({
        month: `${currentMonth.label} (Live)`,
        NetWorth: breakdown.netWorth,
        Assets: breakdown.totalAssets,
        Liabilities: breakdown.totalLiabilities,
      });
    }
    return points;
  }, [sortedSnapshots, currentMonth, breakdown]);

  const handleSaveSnapshot = async () => {
    if (!user) return;
    setSavingSnapshot(true);
    try {
      await setDocument(
        user.uid,
        "financial_snapshots",
        currentMonth.monthKey,
        {
          userId: user.uid,
          month: currentMonth.monthKey,
          snapshotDate: Timestamp.now(),
          totalAssets: breakdown.totalAssets,
          totalLiabilities: breakdown.totalLiabilities,
          netWorth: breakdown.netWorth,
          liquidWalletsBalance: breakdown.assets.walletsCashAndBank,
          gullakBalance: breakdown.assets.gullakBalance,
          goalsBalance: breakdown.assets.goalsBalance,
          portfolioValue: breakdown.assets.portfolioValue,
          receivablesValue: breakdown.assets.receivablesValue,
          manualAssetsValue: breakdown.assets.manualAssetsValue,
          debtsOutstanding: breakdown.liabilities.debtsOutstanding,
          creditCardOutstanding: breakdown.liabilities.creditCardOutstanding,
          manualLiabilitiesValue: breakdown.liabilities.manualLiabilitiesValue,
          createdAt: Timestamp.now(),
        },
        true
      );
      toast.success(`Saved ${currentMonth.label} net worth snapshot`);
    } catch (err) {
      console.error(err);
      toast.error("Failed to save net worth snapshot");
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleAddManualItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amt = Number(itemAmount);
    if (!itemName.trim() || !Number.isFinite(amt) || amt < 0) {
      toast.error("Enter a valid name and non-negative amount");
      return;
    }
    setSubmittingItem(true);
    try {
      await addDocument(user.uid, "net_worth_items", {
        userId: user.uid,
        name: itemName.trim(),
        kind: itemKind,
        category: itemCategory,
        amount: amt,
        valuationType: "manual",
      });
      toast.success(`Added manual ${itemKind}`);
      setItemName("");
      setItemAmount("");
      setModalOpen(false);
    } catch {
      toast.error("Failed to add net worth item");
    } finally {
      setSubmittingItem(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="glass-card border-primary/20 bg-gradient-to-br from-primary/5 via-transparent to-emerald-500/5">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Shield className="h-4 w-4 text-primary" />
              Net Worth History Tracker
            </CardTitle>
            <CardDescription className="text-xs">
              Net Worth = Total Assets − Total Liabilities (automatic ledger + manual valuations, zero transfer double-counting).
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalOpen(true)}
              className="rounded-xl text-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Manual Asset / Liability
            </Button>
            <Button
              size="sm"
              onClick={handleSaveSnapshot}
              disabled={savingSnapshot}
              className="rounded-xl text-xs"
            >
              {savingSnapshot ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="mr-1.5 h-3.5 w-3.5" />
              )}
              Save {currentMonth.label} Snapshot
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Top Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-border bg-card/50">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Current Net Worth
              </span>
              <p className="text-2xl font-black text-emerald-500 mt-1">
                {formatCurrency(breakdown.netWorth)}
              </p>
              {netWorthDelta !== null && (
                <span
                  className={`text-[10px] font-semibold flex items-center gap-1 mt-1 ${
                    netWorthDelta >= 0 ? "text-emerald-500" : "text-destructive"
                  }`}
                >
                  {netWorthDelta >= 0 ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {netWorthDelta >= 0 ? "+" : ""}
                  {formatCurrency(netWorthDelta)} vs last snapshot
                </span>
              )}
            </div>

            <div className="p-4 rounded-xl border border-border bg-card/50">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Total Assets
              </span>
              <p className="text-xl font-bold text-foreground mt-1">
                {formatCurrency(breakdown.totalAssets)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                Wallets, Portfolio, Gullak, Goals, Manual
              </span>
            </div>

            <div className="p-4 rounded-xl border border-border bg-card/50">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Total Liabilities
              </span>
              <p className="text-xl font-bold text-destructive mt-1">
                {formatCurrency(breakdown.totalLiabilities)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                Debts, Credit Cards, Manual Payables
              </span>
            </div>

            <div className="p-4 rounded-xl border border-border bg-card/50">
              <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                Recorded Snapshots
              </span>
              <p className="text-xl font-bold text-primary mt-1">{sortedSnapshots.length}</p>
              <span className="text-[10px] text-muted-foreground">Monthly historical checkpoints</span>
            </div>
          </div>

          {/* Chart */}
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: any) => formatCurrency(Number(v || 0))} />
                <Area
                  type="monotone"
                  dataKey="NetWorth"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#nwGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Asset vs Liability Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-border bg-card/40 space-y-2 text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-emerald-500 uppercase text-[11px]">
                  Assets Breakdown
                </span>
                <Badge variant="outline" className="text-[9px]">Auto + Manual</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Bank & Cash Wallets (Auto)</span>
                <span className="font-semibold">{formatCurrency(breakdown.assets.walletsCashAndBank)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Investment Portfolio (Auto)</span>
                <span className="font-semibold">{formatCurrency(breakdown.assets.portfolioValue)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Savings Gullak (Auto)</span>
                <span className="font-semibold">{formatCurrency(breakdown.assets.gullakBalance)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Unlinked Savings Goals (Auto)</span>
                <span className="font-semibold">{formatCurrency(breakdown.assets.goalsBalance)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Lending Receivables (Auto)</span>
                <span className="font-semibold">{formatCurrency(breakdown.assets.receivablesValue)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Manual Valuations (FDs, Gold, Other)</span>
                <span className="font-semibold">{formatCurrency(breakdown.assets.manualAssetsValue)}</span>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-border bg-card/40 space-y-2 text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-destructive uppercase text-[11px]">
                  Liabilities Breakdown
                </span>
                <Badge variant="outline" className="text-[9px]">Auto + Manual</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Loans & Debts Payable (Auto)</span>
                <span className="font-semibold">{formatCurrency(breakdown.liabilities.debtsOutstanding)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Credit Card Outstanding (Auto)</span>
                <span className="font-semibold">{formatCurrency(breakdown.liabilities.creditCardOutstanding)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Manual Liabilities</span>
                <span className="font-semibold">{formatCurrency(breakdown.liabilities.manualLiabilitiesValue)}</span>
              </div>

              {manualItems.length > 0 && (
                <div className="pt-2 border-t border-border/50 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">
                    Manual Entries
                  </p>
                  {manualItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        {item.name} ({item.kind})
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-semibold">{formatCurrency(item.amount)}</span>
                        <button
                          type="button"
                          onClick={() => user && deleteDocument(user.uid, "net_worth_items", item.id)}
                          className="text-destructive hover:opacity-80"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-[420px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>Add Manual Valuation</DialogTitle>
            <DialogDescription>
              Track assets or liabilities outside your automated ledger (tagged as manual valuation).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddManualItem} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Type</Label>
                <Select value={itemKind} onValueChange={(v) => setItemKind(v as "asset" | "liability")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="asset">Asset</SelectItem>
                    <SelectItem value="liability">Liability</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Input
                  value={itemCategory}
                  onChange={(e) => setItemCategory(e.target.value)}
                  placeholder="Fixed Deposit / Gold / Loan"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Name</Label>
              <Input
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g., Sovereign Gold Bond, Home Loan"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Current Valuation (INR)</Label>
              <Input
                type="number"
                step="any"
                value={itemAmount}
                onChange={(e) => setItemAmount(e.target.value)}
                placeholder="50000"
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submittingItem}>
                {submittingItem ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save Valuation
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
