"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, deleteDocument } from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { toSafeDate, formatSafeDate } from "@/lib/date-utils";
import { Asset } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { AssetForm } from "@/components/portfolio/asset-form";
import { NetWorthTracker } from "@/components/portfolio/net-worth-tracker";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { computePortfolioSummary } from "@/lib/debt-lending-calculations";
import { roundAmount } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  MoreVertical,
  Edit2,
  Trash2,
  TrendingUp,
  TrendingDown,
  Briefcase,
  AlertCircle,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { isAfter } from "date-fns";

const CATEGORY_LABELS: Record<string, string> = {
  mutual_fund: "📈 Mutual Fund",
  direct_stock: "💼 Direct Stock",
  gov_bond: "🇮🇳 Government Bond",
  lic_policy: "🛡️ LIC Policy",
  fixed_deposit: "🔒 Fixed Deposit",
  gold: "🪙 Gold Investment",
  digital_gold: "📱 Digital Gold",
  etf: "📊 ETF",
  ppf: "🐷 PPF",
  nps: "👵 NPS",
  savings_account: "🏦 Savings Account",
  custom: "📦 Custom Asset",
};

const RISK_COLORS: Record<string, string> = {
  low: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
  medium: "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
  high: "bg-red-500/10 text-red-500 border-red-500/20",
};

function PortfolioContent() {
  const { user, profile } = useAuthStore();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");

  const [loading, setLoading] = useState(true);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [mounted, setMounted] = useState(false);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Form Open State
  const [formOpen, setFormOpen] = useState(action === "add");
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 0);
    if (!user) return;

    const unsubscribe = onSnapshotListener(
      user.uid,
      "assets",
      (docs) => {
        setAssets(docs as Asset[]);
        setLoading(false);
      }
    );

    return () => {
      clearTimeout(t);
      unsubscribe();
    };
  }, [user]);

  const handleDelete = async (id: string) => {
    if (!user) return;
    if (confirm("Are you sure you want to remove this asset?")) {
      try {
        await deleteDocument(user.uid, "assets", id);
        toast.success("Asset removed from portfolio");
      } catch (err) {
        console.error(err);
        toast.error("Failed to delete asset");
      }
    }
  };

  const handleEdit = (asset: Asset) => {
    setSelectedAsset(asset);
    setFormOpen(true);
  };

  const handleAddNew = () => {
    setSelectedAsset(null);
    setFormOpen(true);
  };

  // Centralized portfolio calculations
  const { totalInvested, totalCurrentValue, totalGainLoss, returnPercentage } =
    computePortfolioSummary(assets);

  // Best/Worst performers
  let bestPerformer: { name: string; returns: number } | null = null;
  let worstPerformer: { name: string; returns: number } | null = null;

  assets.forEach((a) => {
    const assetReturns = a.investmentAmount > 0 ? ((a.currentValue - a.investmentAmount) / a.investmentAmount) * 100 : 0;
    if (!bestPerformer || assetReturns > bestPerformer.returns) {
      bestPerformer = { name: a.assetName, returns: assetReturns };
    }
    if (!worstPerformer || assetReturns < worstPerformer.returns) {
      worstPerformer = { name: a.assetName, returns: assetReturns };
    }
  });

  // Filtered Assets list
  const filteredAssets = assets.filter((a) => {
    const matchesSearch = a.assetName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      CATEGORY_LABELS[a.category]?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === "all" || a.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  // Chart Allocations Data
  const categoriesList = Array.from(new Set(assets.map((a) => a.category)));
  const categoryChartData = categoriesList.map((cat) => {
    const value = assets.filter((a) => a.category === cat).reduce((sum, a) => sum + a.currentValue, 0);
    return {
      name: CATEGORY_LABELS[cat] || cat,
      value,
    };
  }).filter(c => c.value > 0);

  const riskLevels = ["low", "medium", "high"];
  const riskChartData = riskLevels.map((risk) => {
    const value = assets.filter((a) => a.riskLevel === risk).reduce((sum, a) => sum + a.currentValue, 0);
    return {
      name: risk.toUpperCase() + " RISK",
      value,
    };
  }).filter(r => r.value > 0);

  // Asset allocation values
  const assetChartData = assets.map((a) => ({
    name: a.assetName,
    value: a.currentValue,
  })).slice(0, 5);

  const COLORS = ["#ff5b8a", "#10b981", "#6366f1", "#f59e0b", "#3b82f6", "#ec4899", "#8b5cf6"];
  const RISK_CHART_COLORS = ["#10b981", "#f59e0b", "#ef4444"];

  // Check for maturity warnings
  const now = new Date();
  const maturingSoon = assets.filter((a) => {
    const dateObj = toSafeDate(a.maturityDate);
    if (!dateObj) return false;
    const daysToMaturity = differenceInDays(dateObj, now);
    return daysToMaturity >= 0 && daysToMaturity <= 30;
  });

  function differenceInDays(d1: Date, d2: Date) {
    const t2 = d2.getTime();
    const t1 = d1.getTime();
    return Math.floor((t1 - t2) / (24 * 3600 * 1000));
  }

  return (
    <>
      <PageHeader
        title="Asset Portfolio"
        description="Track stocks, mutual funds, gold, pension pots, and Custom assets value growth in one unified terminal."
        action={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <ModuleExportButtons
              testIdPrefix="portfolio"
              buildTable={() => ({
                title: "Investment Portfolio Report",
                subtitle: "Asset allocation, invested capital, and current valuation",
                userName: profile?.fullName || user?.email || "Budgetly User",
                summaryMetrics: [
                  { label: "Invested", value: `${totalInvested}`, numericAmount: totalInvested },
                  { label: "Current Value", value: `${totalCurrentValue}`, numericAmount: totalCurrentValue },
                  { label: "Gain/Loss", value: `${totalGainLoss}`, numericAmount: totalGainLoss },
                  { label: "Return (%)", value: `${returnPercentage}%` },
                ],
                headers: ["Asset", "Category", "Invested", "Current Value", "Profit/Loss", "Risk"],
                rows: assets.map((a) => [
                  a.assetName,
                  a.category,
                  a.investmentAmount,
                  a.currentValue,
                  roundAmount(a.currentValue - a.investmentAmount),
                  a.riskLevel,
                ]),
                filenamePrefix: "budgetly_portfolio",
              })}
            />
            <Button onClick={handleAddNew} data-testid="portfolio-add-btn" className="rounded-xl bg-primary hover:bg-primary/95 shadow-sm flex-1 sm:flex-initial">
              <Plus className="mr-2 h-4 w-4" /> Add Asset
            </Button>
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-6 select-none">
          {/* Maturing Soon Warning Block */}
          {maturingSoon.length > 0 && (
            <Card className="border-amber-500/20 bg-amber-500/10 text-amber-400">
              <CardContent className="flex items-center gap-3 p-4 text-xs font-semibold">
                <AlertCircle className="h-5 w-5 shrink-0 text-amber-500" />
                <div>
                  <span className="font-bold text-foreground">Maturity Alerts:</span> You have {maturingSoon.length} investment(s) maturing within the next 30 days!
                  <ul className="list-disc pl-4 mt-1 space-y-0.5 text-muted-foreground">
                    {maturingSoon.map((m) => (
                      <li key={m.id}>
                        {m.assetName} matures on {formatSafeDate(m.maturityDate, "MMM dd, yyyy")}
                      </li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Portfolio Metrics Deck */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <Card className="glass-card border-border hover:border-indigo-500/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase block">Total Invested</span>
                <p className="text-base font-bold text-foreground mt-0.5">{formatCurrency(totalInvested)}</p>
              </CardContent>
            </Card>
            <Card className="glass-card border-border hover:border-emerald-500/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase block">Current Value</span>
                <p className="text-base font-bold text-foreground mt-0.5">{formatCurrency(totalCurrentValue)}</p>
              </CardContent>
            </Card>
            <Card className="glass-card border-border hover:border-primary/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase block">Net Gain/Loss</span>
                <p className={`text-base font-bold mt-0.5 flex items-center gap-1 ${
                  totalGainLoss >= 0 ? "text-emerald-500" : "text-primary"
                }`}>
                  {totalGainLoss >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                  {totalGainLoss >= 0 ? "+" : ""}{formatCurrency(totalGainLoss)}
                </p>
              </CardContent>
            </Card>
            <Card className="glass-card border-border hover:border-emerald-500/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase block">Total Returns</span>
                <p className={`text-base font-bold mt-0.5 ${totalGainLoss >= 0 ? "text-emerald-500" : "text-primary"}`}>
                  {returnPercentage.toFixed(2)}%
                </p>
              </CardContent>
            </Card>
            <Card className="glass-card border-border hover:border-primary/10 transition-colors">
              <CardContent className="pt-4 pb-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase block">Best Performer</span>
                <p className="text-xs font-bold text-foreground truncate mt-1">
                  {bestPerformer ? `${(bestPerformer as any).name} (+${(bestPerformer as any).returns.toFixed(0)}%)` : "N/A"}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Asset Allocation & Risk Distribution Graphs */}
          {assets.length > 0 && mounted && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Asset Allocation Chart */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Allocation Details</CardTitle>
                  <CardDescription className="text-xs">Top holdings by Current Value.</CardDescription>
                </CardHeader>
                <CardContent className="h-[280px]">
                  <div className="relative w-full h-[280px]">
                    <ResponsiveContainer width="100%" height={280}>
                      <PieChart>
                        <Pie
                          data={assetChartData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          paddingAngle={3}
                          dataKey="value"
                        >
                          {assetChartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: 9 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              {/* Category Allocation Chart */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Category Allocation</CardTitle>
                  <CardDescription className="text-xs">Holdings across different asset types.</CardDescription>
                </CardHeader>
                <CardContent className="h-[280px]">
                  <div className="relative w-full h-[280px]">
                    <ResponsiveContainer width="100%" height={280}>
                      <PieChart>
                        <Pie
                          data={categoryChartData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={80}
                          paddingAngle={3}
                          dataKey="value"
                        >
                          {categoryChartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[(index + 3) % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: 9 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              {/* Risk Level Distribution Chart */}
              <Card className="glass-card border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Risk Exposure</CardTitle>
                  <CardDescription className="text-xs">Holdings grouped by custom risk levels.</CardDescription>
                </CardHeader>
                <CardContent className="h-[280px]">
                  <div className="relative w-full h-[280px]">
                    <ResponsiveContainer width="100%" height={280}>
                      <BarChart data={riskChartData} margin={{ left: -10, right: 10, top: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(value: any) => formatCurrency(Number(value || 0))} />
                        <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                          {riskChartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={RISK_CHART_COLORS[index % RISK_CHART_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Filters Bar & Asset Table List */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 bg-card/40 p-3 rounded-xl border border-border">
              {/* Search */}
              <div className="relative w-full sm:max-w-[300px]">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search assets..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 bg-background/50 border-input text-xs"
                />
              </div>

              {/* Category Filter */}
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground shrink-0" />
                <Select value={categoryFilter} onValueChange={(val) => setCategoryFilter(val || "all")}>
                  <SelectTrigger size="sm" className="w-full sm:w-[180px] text-xs">
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent className="text-xs">
                    <SelectItem value="all">All Categories</SelectItem>
                    {Object.entries(CATEGORY_LABELS).map(([key, val]) => (
                      <SelectItem key={key} value={key}>{val}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {filteredAssets.length === 0 ? (
              <EmptyState
                title={assets.length === 0 ? "No investments listed" : "No matching assets"}
                description={
                  assets.length === 0
                    ? "Start tracking your mutual funds, stock investments, FDs, and gold portfolios."
                    : "Reset filters or type another search term."
                }
                actionLabel={assets.length === 0 ? "Add Asset" : undefined}
                onAction={assets.length === 0 ? handleAddNew : undefined}
              />
            ) : (
              <Card className="glass-card border-border">
                <CardContent className="p-0">
                  <div className="divide-y divide-border/60">
                    <AnimatePresence initial={false}>
                      {filteredAssets.map((asset) => {
                        const profit = asset.currentValue - asset.investmentAmount;
                        const gainsPercent = asset.investmentAmount > 0 ? (profit / asset.investmentAmount) * 100 : 0;
                        const matDate = toSafeDate(asset.maturityDate);
                        const hasMatured = matDate ? isAfter(new Date(), matDate) : false;

                        return (
                          <motion.div
                            key={asset.id}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-4 hover:bg-accent/40 transition-colors gap-3"
                          >
                            {/* Left details */}
                            <div className="flex items-center gap-3">
                              <div className="h-9 w-9 rounded-xl bg-background border border-border flex items-center justify-center text-primary shrink-0 shadow-sm">
                                <Briefcase className="h-4 w-4" />
                              </div>
                              <div>
                                <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5 flex-wrap">
                                  {asset.assetName}
                                  <Badge className={`text-[8px] font-semibold border ${RISK_COLORS[asset.riskLevel]}`}>
                                    {asset.riskLevel.toUpperCase()} RISK
                                  </Badge>
                                  {hasMatured && (
                                    <Badge className="text-[8px] font-bold bg-amber-500/10 text-amber-500 border border-amber-500/20">
                                      MATURED
                                    </Badge>
                                  )}
                                </h4>
                                <p className="text-[10px] text-muted-foreground mt-0.5">
                                  Category: {CATEGORY_LABELS[asset.category] || asset.category} • Purchase: {formatSafeDate(asset.purchaseDate, "MMM dd, yyyy")}
                                </p>
                              </div>
                            </div>

                            {/* Values & Actions */}
                            <div className="flex items-center justify-between sm:justify-end gap-5 w-full sm:w-auto">
                              <div className="flex flex-col items-end">
                                <span className="text-xs font-bold text-foreground">
                                  {formatCurrency(asset.currentValue)}
                                </span>
                                <span className={`text-[10px] font-medium flex items-center gap-0.5 ${
                                  profit >= 0 ? "text-emerald-500" : "text-primary"
                                }`}>
                                  {profit >= 0 ? "+" : ""}{formatCurrency(profit)} ({profit >= 0 ? "+" : ""}{gainsPercent.toFixed(1)}%)
                                </span>
                              </div>

                              <DropdownMenu>
                                <DropdownMenuTrigger render={
                                  <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg border-border" />
                                }>
                                  <MoreVertical className="h-4 w-4 text-muted-foreground" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-[150px] premium-dropdown">
                                  <DropdownMenuItem
                                    onClick={() => handleEdit(asset)}
                                    className="flex items-center gap-2 cursor-pointer text-xs font-semibold"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" /> Edit Asset
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => handleDelete(asset.id)}
                                    className="flex items-center gap-2 text-destructive cursor-pointer hover:bg-destructive/10 text-xs font-semibold"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" /> Remove
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {!loading && <NetWorthTracker assets={assets} />}

      {/* Asset Addition Form Dialog */}
      <AssetForm
        open={formOpen}
        onOpenChange={setFormOpen}
        assetId={selectedAsset?.id}
        initialData={
          selectedAsset
            ? {
                assetName: selectedAsset.assetName,
                category: selectedAsset.category,
                investmentAmount: selectedAsset.investmentAmount,
                currentValue: selectedAsset.currentValue,
                purchaseDate: toSafeDate(selectedAsset.purchaseDate),
                maturityDate: toSafeDate(selectedAsset.maturityDate),
                riskLevel: selectedAsset.riskLevel,
                notes: selectedAsset.notes,
              }
            : undefined
        }
      />
    </>
  );
}

export default function PortfolioPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <PortfolioContent />
    </Suspense>
  );
}
