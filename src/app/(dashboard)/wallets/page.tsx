"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import {
  addDocument,
  executeWalletTransfer,
  onSnapshotListener,
  orderBy,
  Timestamp,
  updateDocument,
} from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { compareDatesDesc, formatSafeDate, toISTCalendarDate } from "@/lib/date-utils";
import { WALLET_TYPES } from "@/lib/constants";
import { SUPPORTED_CURRENCIES } from "@/lib/currency";
import { Expense, Income, Wallet, WalletTransfer, WalletType } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  Plus,
  ArrowRightLeft,
  Wallet as WalletIcon,
  Archive,
  ArchiveRestore,
  Edit2,
  History,
  ArrowUpRight,
  ArrowDownRight,
  Loader2,
  CreditCard,
} from "lucide-react";
import { toast } from "sonner";

export default function WalletsPage() {
  const { user, profile } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [transfers, setTransfers] = useState<WalletTransfer[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [showArchived, setShowArchived] = useState(false);

  // Create / Edit Wallet Dialog
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);
  const [wName, setWName] = useState("");
  const [wType, setWType] = useState<WalletType>("savings_account");
  const [wCurrency, setWCurrency] = useState(profile?.preferences?.currency || "INR");
  const [wBalance, setWBalance] = useState("");
  const [wCreditLimit, setWCreditLimit] = useState("");
  const [wInstitution, setWInstitution] = useState("");
  const [savingWallet, setSavingWallet] = useState(false);

  // Transfer Dialog
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [fromWalletId, setFromWalletId] = useState("");
  const [toWalletId, setToWalletId] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferDate, setTransferDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [transferNotes, setTransferNotes] = useState("");
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  // Wallet History Dialog
  const [historyWallet, setHistoryWallet] = useState<Wallet | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsubWallets = onSnapshotListener(
      user.uid,
      "wallets",
      (docs) => {
        setWallets(docs as Wallet[]);
        setLoading(false);
      },
      [orderBy("createdAt", "asc")]
    );
    const unsubTransfers = onSnapshotListener(
      user.uid,
      "transfers",
      (docs) => setTransfers(docs as WalletTransfer[]),
      [orderBy("date", "desc")]
    );
    const unsubExpenses = onSnapshotListener(
      user.uid,
      "expenses",
      (docs) => setExpenses(docs as Expense[]),
      [orderBy("date", "desc")]
    );
    const unsubIncomes = onSnapshotListener(
      user.uid,
      "income",
      (docs) => setIncomes(docs as Income[]),
      [orderBy("date", "desc")]
    );

    return () => {
      unsubWallets();
      unsubTransfers();
      unsubExpenses();
      unsubIncomes();
    };
  }, [user]);

  const activeWallets = useMemo(() => wallets.filter((w) => !w.isArchived), [wallets]);
  const archivedWallets = useMemo(() => wallets.filter((w) => w.isArchived), [wallets]);
  const displayedWallets = showArchived ? wallets : activeWallets;

  const totalLiquidBalance = useMemo(
    () =>
      activeWallets
        .filter((w) => w.type !== "credit_card")
        .reduce((s, w) => s + (Number(w.currentBalance) || 0), 0),
    [activeWallets]
  );

  const totalCreditOwed = useMemo(
    () =>
      activeWallets
        .filter((w) => w.type === "credit_card" && (Number(w.currentBalance) || 0) < 0)
        .reduce((s, w) => s + Math.abs(Number(w.currentBalance) || 0), 0),
    [activeWallets]
  );

  const openCreateWallet = () => {
    setEditingWallet(null);
    setWName("");
    setWType("savings_account");
    setWCurrency(profile?.preferences?.currency || "INR");
    setWBalance("0");
    setWCreditLimit("");
    setWInstitution("");
    setWalletModalOpen(true);
  };

  const openEditWallet = (wallet: Wallet) => {
    setEditingWallet(wallet);
    setWName(wallet.name);
    setWType(wallet.type);
    setWCurrency(wallet.currency || "INR");
    setWBalance(String(wallet.currentBalance ?? 0));
    setWCreditLimit(wallet.creditLimit ? String(wallet.creditLimit) : "");
    setWInstitution(wallet.institution || "");
    setWalletModalOpen(true);
  };

  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const trimmed = wName.trim();
    if (!trimmed) {
      toast.error("Please enter a wallet name");
      return;
    }
    const numericBalance = Number(wBalance || 0);
    if (!Number.isFinite(numericBalance)) {
      toast.error("Please enter a valid balance");
      return;
    }

    setSavingWallet(true);
    try {
      if (editingWallet) {
        await updateDocument(user.uid, "wallets", editingWallet.id, {
          name: trimmed,
          type: wType,
          currency: wCurrency,
          currentBalance: numericBalance,
          creditLimit: wType === "credit_card" && wCreditLimit ? Number(wCreditLimit) : null,
          institution: wInstitution.trim(),
        });
        toast.success("Wallet updated");
      } else {
        await addDocument(user.uid, "wallets", {
          userId: user.uid,
          name: trimmed,
          type: wType,
          currency: wCurrency,
          startingBalance: numericBalance,
          currentBalance: numericBalance,
          creditLimit: wType === "credit_card" && wCreditLimit ? Number(wCreditLimit) : null,
          institution: wInstitution.trim(),
          isArchived: false,
          isDefault: wallets.length === 0,
        });
        toast.success("Wallet created");
      }
      setWalletModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to save wallet");
    } finally {
      setSavingWallet(false);
    }
  };

  const handleToggleArchive = async (wallet: Wallet) => {
    if (!user) return;
    try {
      await updateDocument(user.uid, "wallets", wallet.id, {
        isArchived: !wallet.isArchived,
      });
      toast.success(wallet.isArchived ? "Wallet restored" : "Wallet archived");
    } catch {
      toast.error("Failed to update wallet status");
    }
  };

  const handleOpenTransfer = () => {
    if (activeWallets.length < 2) {
      toast.info("Create at least two active wallets to make a transfer.");
      return;
    }
    setFromWalletId(activeWallets[0].id);
    setToWalletId(activeWallets[1].id);
    setTransferAmount("");
    setTransferNotes("");
    setTransferModalOpen(true);
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const fromW = activeWallets.find((w) => w.id === fromWalletId);
    const toW = activeWallets.find((w) => w.id === toWalletId);
    const amt = Number(transferAmount);
    if (!fromW || !toW) {
      toast.error("Select both source and destination wallets");
      return;
    }
    if (fromW.id === toW.id) {
      toast.error("Source and destination wallets must be different");
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Enter a valid positive transfer amount");
      return;
    }

    setSubmittingTransfer(true);
    try {
      const parsed = new Date(`${transferDate}T12:00:00+05:30`);
      await executeWalletTransfer(user.uid, {
        fromWalletId: fromW.id,
        fromWalletName: fromW.name,
        toWalletId: toW.id,
        toWalletName: toW.name,
        amount: amt,
        currency: fromW.currency || "INR",
        date: Number.isNaN(parsed.getTime()) ? new Date() : toISTCalendarDate(parsed),
        notes: transferNotes.trim(),
      });
      toast.success(
        `Transferred ${formatCurrency(amt, fromW.currency || "INR")} from ${fromW.name} to ${toW.name}`
      );
      setTransferModalOpen(false);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || "Transfer failed");
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const historyItems = useMemo(() => {
    if (!historyWallet) return [];
    const items: {
      id: string;
      kind: "expense" | "income" | "transfer_out" | "transfer_in";
      title: string;
      amount: number;
      date: Timestamp;
      notes?: string;
    }[] = [];

    expenses
      .filter((e) => e.walletId === historyWallet.id)
      .forEach((e) =>
        items.push({
          id: `exp_${e.id}`,
          kind: "expense",
          title: `Expense • ${e.category}`,
          amount: e.amount,
          date: e.date,
          notes: e.notes,
        })
      );

    incomes
      .filter((i) => i.walletId === historyWallet.id)
      .forEach((i) =>
        items.push({
          id: `inc_${i.id}`,
          kind: "income",
          title: `Income • ${i.source}`,
          amount: i.amount,
          date: i.date,
          notes: i.notes,
        })
      );

    transfers.forEach((t) => {
      if (t.fromWalletId === historyWallet.id) {
        items.push({
          id: `trout_${t.id}`,
          kind: "transfer_out",
          title: `Transfer to ${t.toWalletName}`,
          amount: t.amount,
          date: t.date,
          notes: t.notes,
        });
      }
      if (t.toWalletId === historyWallet.id) {
        items.push({
          id: `trin_${t.id}`,
          kind: "transfer_in",
          title: `Transfer from ${t.fromWalletName}`,
          amount: t.amount,
          date: t.date,
          notes: t.notes,
        });
      }
    });

    return items.sort((a, b) => compareDatesDesc(a.date, b.date));
  }, [historyWallet, expenses, incomes, transfers]);

  const getWalletMeta = (type: WalletType) =>
    WALLET_TYPES.find((t) => t.value === type) || WALLET_TYPES[WALLET_TYPES.length - 1];

  return (
    <>
      <PageHeader
        title="Wallets & Accounts"
        description="Manage bank accounts, UPI wallets, cash, and credit cards. Transfers between wallets never distort income or expenses."
        action={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <ModuleExportButtons
              testIdPrefix="wallets"
              buildTable={() => ({
                title: "Wallets & Accounts Summary",
                subtitle: "Balances and internal transfer records",
                userName: profile?.fullName || user?.email || "Budgetly User",
                summaryMetrics: [
                  { label: "Total Liquid Balance", value: `${totalLiquidBalance}`, numericAmount: totalLiquidBalance },
                  { label: "Credit Owed", value: `${totalCreditOwed}`, numericAmount: totalCreditOwed },
                  { label: "Active Wallets", value: `${activeWallets.length}` },
                ],
                headers: ["Wallet", "Type", "Currency", "Opening", "Current Balance", "Status"],
                rows: wallets.map((w) => [
                  w.name,
                  w.type,
                  w.currency || "INR",
                  w.startingBalance,
                  w.currentBalance,
                  w.isArchived ? "Archived" : "Active",
                ]),
                filenamePrefix: "budgetly_wallets",
              })}
            />
            {archivedWallets.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowArchived((s) => !s)}
                className="rounded-xl text-xs"
              >
                {showArchived ? "Hide Archived" : `Archived (${archivedWallets.length})`}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={handleOpenTransfer}
              data-testid="wallets-transfer-btn"
              className="rounded-xl border-border bg-card hover:bg-accent"
            >
              <ArrowRightLeft className="mr-2 h-4 w-4 text-primary" /> Transfer
            </Button>
            <Button onClick={openCreateWallet} data-testid="wallets-add-btn" className="rounded-xl bg-primary hover:bg-primary/95">
              <Plus className="mr-2 h-4 w-4" /> Add Wallet
            </Button>
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 select-none">
            <Card className="glass-card border-emerald-500/20 bg-gradient-to-br from-emerald-500/5 to-transparent p-4">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Total Liquid Wallet Balance
              </span>
              <p className="text-2xl font-black text-emerald-500 mt-1">
                {formatCurrency(totalLiquidBalance)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                Across {activeWallets.filter((w) => w.type !== "credit_card").length} active cash/bank accounts
              </span>
            </Card>

            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Credit Card Outstanding
              </span>
              <p className="text-2xl font-black text-destructive mt-1">
                {formatCurrency(totalCreditOwed)}
              </p>
              <span className="text-[10px] text-muted-foreground">
                Counted under Liabilities in Net Worth
              </span>
            </Card>

            <Card className="glass-card border-border p-4">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Internal Transfers Logged
              </span>
              <p className="text-2xl font-black text-primary mt-1">{transfers.length}</p>
              <span className="text-[10px] text-muted-foreground">
                Zero double-counting in Income/Expenses
              </span>
            </Card>
          </div>

          {displayedWallets.length === 0 ? (
            <EmptyState
              icon={<WalletIcon className="h-6 w-6" />}
              title="No wallets added yet"
              description="Add your bank accounts, UPI wallets, cash, or credit cards to track exact balances and transfers."
              actionLabel="Add First Wallet"
              onAction={openCreateWallet}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedWallets.map((wallet) => {
                const meta = getWalletMeta(wallet.type);
                return (
                  <Card
                    key={wallet.id}
                    className={`glass-card border-border transition-all ${
                      wallet.isArchived ? "opacity-60" : "hover:border-primary/30"
                    }`}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="h-10 w-10 rounded-xl bg-background border border-border flex items-center justify-center text-lg">
                            {meta.icon}
                          </div>
                          <div className="min-w-0">
                            <CardTitle className="text-base truncate">{wallet.name}</CardTitle>
                            <CardDescription className="text-xs truncate">
                              {meta.label}
                              {wallet.institution ? ` • ${wallet.institution}` : ""}
                            </CardDescription>
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px] shrink-0">
                          {wallet.currency || "INR"}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <p className="text-2xl font-black tracking-tight">
                          {formatCurrency(wallet.currentBalance, wallet.currency || "INR")}
                        </p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          Starting balance: {formatCurrency(wallet.startingBalance, wallet.currency || "INR")}
                          {wallet.type === "credit_card" && wallet.creditLimit
                            ? ` • Limit ${formatCurrency(wallet.creditLimit, wallet.currency || "INR")}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 pt-1 border-t border-border/50">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs flex-1"
                          onClick={() => setHistoryWallet(wallet)}
                        >
                          <History className="mr-1.5 h-3.5 w-3.5" /> History
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => openEditWallet(wallet)}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs text-muted-foreground"
                          onClick={() => handleToggleArchive(wallet)}
                          title={wallet.isArchived ? "Restore wallet" : "Archive wallet"}
                        >
                          {wallet.isArchived ? (
                            <ArchiveRestore className="h-3.5 w-3.5" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Recent Wallet Transfers */}
          {transfers.length > 0 && (
            <Card className="glass-card border-border">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ArrowRightLeft className="h-4 w-4 text-primary" />
                  Recent Wallet Transfers
                </CardTitle>
                <CardDescription className="text-xs">
                  Linked internal transfers excluded from income and expense totals.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-border/60 p-0">
                {transfers.slice(0, 10).map((t) => (
                  <div key={t.id} className="flex items-center justify-between px-6 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {t.fromWalletName} → {t.toWalletName}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {formatSafeDate(t.date, "MMM dd, yyyy")}
                        {t.notes ? ` • ${t.notes}` : ""}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-primary">
                        {formatCurrency(t.amount, t.currency || "INR")}
                      </p>
                      <span className="text-[9px] text-muted-foreground font-mono">
                        {t.linkedTransferId}
                      </span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Create/Edit Wallet Dialog */}
      <Dialog open={walletModalOpen} onOpenChange={setWalletModalOpen}>
        <DialogContent className="sm:max-w-[440px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>{editingWallet ? "Edit Wallet" : "Add Wallet"}</DialogTitle>
            <DialogDescription>
              Configure an account or payment wallet for tracking balances.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveWallet} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Wallet Name</Label>
              <Input
                placeholder="e.g., HDFC Savings, Cash, PhonePe UPI"
                value={wName}
                onChange={(e) => setWName(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Account Type</Label>
                <Select value={wType} onValueChange={(v) => setWType(v as WalletType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WALLET_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.icon} {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Currency</Label>
                <Select value={wCurrency} onValueChange={(v) => setWCurrency(v || "INR")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.code} ({c.symbol})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{editingWallet ? "Current Balance" : "Starting Balance"}</Label>
                <Input
                  type="number"
                  step="any"
                  value={wBalance}
                  onChange={(e) => setWBalance(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Institution (Optional)</Label>
                <Input
                  placeholder="e.g., HDFC, SBI"
                  value={wInstitution}
                  onChange={(e) => setWInstitution(e.target.value)}
                />
              </div>
            </div>

            {wType === "credit_card" && (
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5">
                  <CreditCard className="h-3.5 w-3.5" /> Credit Limit (Optional)
                </Label>
                <Input
                  type="number"
                  step="any"
                  placeholder="e.g., 100000"
                  value={wCreditLimit}
                  onChange={(e) => setWCreditLimit(e.target.value)}
                />
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setWalletModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingWallet}>
                {savingWallet ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save Wallet
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Transfer Modal */}
      <Dialog open={transferModalOpen} onOpenChange={setTransferModalOpen}>
        <DialogContent className="sm:max-w-[440px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>Transfer Between Wallets</DialogTitle>
            <DialogDescription>
              Moves money cleanly between your own accounts without affecting income or spending totals.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTransferSubmit} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>From Wallet</Label>
                <Select value={fromWalletId} onValueChange={(v) => setFromWalletId(v || "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Source" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeWallets.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({formatCurrency(w.currentBalance, w.currency || "INR")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>To Wallet</Label>
                <Select value={toWalletId} onValueChange={(v) => setToWalletId(v || "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Destination" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeWallets.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({formatCurrency(w.currentBalance, w.currency || "INR")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Amount</Label>
                <Input
                  type="number"
                  step="any"
                  placeholder="5000"
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Notes (Optional)</Label>
              <Textarea
                placeholder="e.g., Monthly UPI wallet top-up"
                value={transferNotes}
                onChange={(e) => setTransferNotes(e.target.value)}
                className="h-16 resize-none"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTransferModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submittingTransfer}>
                {submittingTransfer ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Confirm Transfer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Wallet Transaction History Dialog */}
      <Dialog open={!!historyWallet} onOpenChange={(o) => !o && setHistoryWallet(null)}>
        <DialogContent className="sm:max-w-[540px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>{historyWallet?.name} — Activity History</DialogTitle>
            <DialogDescription>
              Current balance:{" "}
              {historyWallet
                ? formatCurrency(historyWallet.currentBalance, historyWallet.currency || "INR")
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto divide-y divide-border/60">
            {historyItems.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No transactions linked to this wallet yet.
              </p>
            ) : (
              historyItems.map((item) => {
                const isInflow = item.kind === "income" || item.kind === "transfer_in";
                return (
                  <div key={item.id} className="flex items-center justify-between py-3 px-1">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`h-7 w-7 rounded-lg flex items-center justify-center ${
                          isInflow
                            ? "bg-emerald-500/10 text-emerald-500"
                            : "bg-primary/10 text-primary"
                        }`}
                      >
                        {isInflow ? (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDownRight className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold capitalize truncate">{item.title}</p>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {formatSafeDate(item.date, "MMM dd, yyyy")}
                          {item.notes ? ` • ${item.notes}` : ""}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        isInflow ? "text-emerald-500" : "text-primary"
                      }`}
                    >
                      {isInflow ? "+" : "-"}
                      {formatCurrency(item.amount, historyWallet?.currency || "INR")}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
