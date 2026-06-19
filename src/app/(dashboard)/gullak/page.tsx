"use client";

import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, addDocument, updateDocument, deleteDocument, addAuditLog } from "@/lib/firebase/firestore";
import { formatCurrency } from "@/lib/utils";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  ArrowDownRight,
  ArrowUpRight,
  Lock,
  Unlock,
  History,
  Calendar as CalendarIcon,
  Loader2,
  ShieldAlert,
  MoreVertical,
  Edit2,
  Trash2,
  Eye,
} from "lucide-react";
import { format, isAfter } from "date-fns";

import { toast } from "sonner";
import { Timestamp } from "firebase/firestore";

interface GullakState {
  goalAmount: number;
  currentSavings: number;
  lockedUntil?: Timestamp | null;
}

interface GullakTransaction {
  id: string;
  amount: number;
  type: "deposit" | "withdrawal";
  date: Timestamp;
  notes: string;
  runningBalance?: number;
}

function GullakContent() {
  const { user } = useAuthStore();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");



  // Core Gullak States
  const [gullak, setGullak] = useState<GullakState>({
    goalAmount: 10000,
    currentSavings: 0,
    lockedUntil: null,
  });
  const [transactions, setTransactions] = useState<GullakTransaction[]>([]);

  // Dialog & Form States
  const [actionType, setActionType] = useState<"deposit" | "withdrawal" | null>(
    action === "deposit" ? "deposit" : action === "withdraw" ? "withdrawal" : null
  );
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Edit Transaction States
  const [editOpen, setEditOpen] = useState(false);
  const [editTx, setEditTx] = useState<GullakTransaction | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editDate, setEditDate] = useState<Date>(new Date());

  // Delete Transaction States
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTx, setDeleteTx] = useState<GullakTransaction | null>(null);

  // Details View States
  const [txDetailsOpen, setTxDetailsOpen] = useState(false);
  const [detailTx, setDetailTx] = useState<any>(null);

  // Goal Setting States
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalVal, setGoalVal] = useState("");
  const [lockDate, setLockDate] = useState<Date | null>(null);

  // Animation Trigger States
  const [animateCoin, setAnimateCoin] = useState(false);
  const [animateCrack, setAnimateCrack] = useState(false);
  const [emergencyBypass, setEmergencyBypass] = useState(false);

  // Load Gullak data from Firestore
  useEffect(() => {
    if (!user) return;

    // Listen to configs
    const unsubConfig = onSnapshotListener(
      user.uid,
      "gullak_config",
      (docs) => {
        if (docs && docs.length > 0) {
          setGullak(docs[0] as GullakState);
        } else {
          // Initialize default document
          addDocument(user.uid, "gullak_config", {
            goalAmount: 10000,
            currentSavings: 0,
            lockedUntil: null,
          });
        }
      }
    );

    // Listen to transaction records
    const unsubTx = onSnapshotListener(
      user.uid,
      "gullak_transactions",
      (docs) => {
        setTransactions(
          (docs as GullakTransaction[]).sort(
            (a, b) => b.date.toMillis() - a.date.toMillis()
          )
        );
      }
    );

    return () => {
      unsubConfig();
      unsubTx();
    };
  }, [user]);

  const handleAction = (type: "deposit" | "withdrawal") => {
    setActionType(type);
    setAmount("");
    setNotes("");
    setEmergencyBypass(false);
  };

  const handleSaveGoal = async () => {
    if (!user) return;
    const gVal = Number(goalVal);
    if (!gVal || gVal <= 0) {
      toast.error("Please enter a valid goal amount");
      return;
    }

    try {
      // Find the document ID of config
      const configId = (gullak as any).id;
      if (configId) {
        await updateDocument(user.uid, "gullak_config", configId, {
          goalAmount: gVal,
          lockedUntil: lockDate ? Timestamp.fromDate(lockDate) : null,
        });
      }
      toast.success("Savings Goal updated successfully!");
      setGoalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to update goal");
    }
  };

  const executeTransaction = async () => {
    if (!user) return;
    const val = Number(amount);
    if (!val || val <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }

    const configId = (gullak as any).id;
    if (!configId) return;

    const isLocked = !!(gullak.lockedUntil && isAfter(gullak.lockedUntil.toDate(), new Date()));

    if (actionType === "withdrawal") {
      if (val > gullak.currentSavings) {
        toast.error("Insufficient balance in Gullak");
        return;
      }
      if (isLocked && !emergencyBypass) {
        toast.error("Savings are locked! Toggle Emergency Bypass to withdraw.");
        return;
      }
    }

    setSubmitting(true);
    try {
      // 1. Log linked ledger first to get its ID
      let linkedLedgerId = "";
      if (actionType === "deposit") {
        setAnimateCoin(true);
        setTimeout(() => setAnimateCoin(false), 1200);
        linkedLedgerId = await addDocument(user.uid, "expenses", {
          amount: val,
          category: "other",
          date: Timestamp.now(),
          notes: `Gullak Deposit: ${notes || "Dropped savings into Gullak"}`,
        });
      } else {
        setAnimateCrack(true);
        setTimeout(() => setAnimateCrack(false), 1200);
        linkedLedgerId = await addDocument(user.uid, "income", {
          amount: val,
          source: "other",
          date: Timestamp.now(),
          notes: `Gullak Withdrawal: ${notes || "Emergency Gullak withdrawal"}`,
        });
      }

      // 2. Log Gullak transaction with linkedLedgerId
      const txData = {
        amount: val,
        type: actionType,
        date: Timestamp.now(),
        notes: notes || (actionType === "deposit" ? "Gullak deposit" : "Gullak withdrawal"),
        linkedLedgerId,
      };
      const txId = await addDocument(user.uid, "gullak_transactions", txData);

      // 3. Write audit log
      await addAuditLog(
        user.uid,
        "CREATE",
        "gullak_transactions",
        txId,
        null,
        txData
      );

      // 4. Adjust Gullak configuration
      const newSavings =
        actionType === "deposit"
          ? gullak.currentSavings + val
          : gullak.currentSavings - val;

      await updateDocument(user.uid, "gullak_config", configId, {
        currentSavings: newSavings,
      });

      if (actionType === "deposit") {
        toast.success("Money dropped into Gullak!");
      } else {
        toast.success("Money withdrawn from Gullak!");
      }

      setActionType(null);
    } catch (err) {
      console.error(err);
      toast.error("Transaction failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (tx: GullakTransaction) => {
    setEditTx(tx);
    setEditAmount(tx.amount.toString());
    setEditNotes(tx.notes);
    setEditDate(tx.date.toDate());
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!user || !editTx) return;
    const newAmount = Number(editAmount);
    if (!newAmount || newAmount <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }

    setSubmitting(true);
    try {
      const configId = (gullak as any).id;
      if (!configId) return;

      const oldAmount = editTx.amount;
      const type = editTx.type;

      // 1. Write audit log
      await addAuditLog(
        user.uid,
        "UPDATE",
        "gullak_transactions",
        editTx.id,
        { amount: oldAmount, notes: editTx.notes, date: editTx.date },
        { amount: newAmount, notes: editNotes, date: Timestamp.fromDate(editDate) }
      );

      // 2. Update Gullak transaction document
      await updateDocument(user.uid, "gullak_transactions", editTx.id, {
        amount: newAmount,
        notes: editNotes,
        date: Timestamp.fromDate(editDate),
      });

      // 3. Update Gullak balance configuration
      const diff = newAmount - oldAmount;
      const newSavings = type === "deposit"
        ? gullak.currentSavings + diff
        : gullak.currentSavings - diff;

      await updateDocument(user.uid, "gullak_config", configId, {
        currentSavings: Math.max(0, newSavings),
      });

      // 4. Update the corresponding linked ledger entry (if it exists)
      const linkedId = (editTx as any).linkedLedgerId;
      if (linkedId) {
        if (type === "deposit") {
          await updateDocument(user.uid, "expenses", linkedId, {
            amount: newAmount,
            notes: `Gullak Deposit: ${editNotes || "Dropped savings into Gullak"}`,
            date: Timestamp.fromDate(editDate),
          });
        } else {
          await updateDocument(user.uid, "income", linkedId, {
            amount: newAmount,
            notes: `Gullak Withdrawal: ${editNotes || "Emergency Gullak withdrawal"}`,
            date: Timestamp.fromDate(editDate),
          });
        }
      }

      toast.success("Transaction updated successfully!");
      setEditOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to update transaction");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDelete = (tx: GullakTransaction) => {
    setDeleteTx(tx);
    setDeleteOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!user || !deleteTx) return;

    setSubmitting(true);
    try {
      const configId = (gullak as any).id;
      if (!configId) return;

      // 1. Write audit log
      await addAuditLog(
        user.uid,
        "DELETE",
        "gullak_transactions",
        deleteTx.id,
        { amount: deleteTx.amount, notes: deleteTx.notes, date: deleteTx.date, type: deleteTx.type },
        null
      );

      // 2. Delete Gullak transaction document
      await deleteDocument(user.uid, "gullak_transactions", deleteTx.id);

      // 3. Recalculate and update Gullak balance configuration
      const newSavings = deleteTx.type === "deposit"
        ? gullak.currentSavings - deleteTx.amount
        : gullak.currentSavings + deleteTx.amount;

      await updateDocument(user.uid, "gullak_config", configId, {
        currentSavings: Math.max(0, newSavings),
      });

      // 4. Delete the corresponding linked ledger entry
      const linkedId = (deleteTx as any).linkedLedgerId;
      if (linkedId) {
        if (deleteTx.type === "deposit") {
          await deleteDocument(user.uid, "expenses", linkedId);
        } else {
          await deleteDocument(user.uid, "income", linkedId);
        }
      }

      toast.success("Transaction deleted successfully!");
      setDeleteOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to delete transaction");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDetails = (tx: GullakTransaction, runningBalance: number) => {
    setDetailTx({ ...tx, runningBalance });
    setTxDetailsOpen(true);
  };

  const progressPercent = gullak.goalAmount > 0 ? Math.min(100, Math.round((gullak.currentSavings / gullak.goalAmount) * 100)) : 0;
  const remainingGoal = Math.max(0, gullak.goalAmount - gullak.currentSavings);
  const isLockedCurrently = !!(gullak.lockedUntil && isAfter(gullak.lockedUntil.toDate(), new Date()));

  // Chronological running balance calculation
  const sortedOldToNew = [...transactions].sort((a, b) => a.date.toMillis() - b.date.toMillis());
  const computedTxs = sortedOldToNew.reduce<{
    list: (GullakTransaction & { runningBalance: number })[];
    savings: number;
  }>((acc, tx) => {
    const nextSavings = tx.type === "deposit" ? acc.savings + tx.amount : acc.savings - tx.amount;
    return {
      list: [...acc.list, { ...tx, runningBalance: nextSavings }],
      savings: nextSavings,
    };
  }, { list: [], savings: 0 }).list;
  // Newest first for display
  const displayTransactions = [...computedTxs].reverse();

  // Dynamic speech quote for Teddy
  let teddyQuote = "Your savings are safe.";
  if (progressPercent >= 100) {
    teddyQuote = "Unbelievable! You have fully achieved your savings goal! 🎉";
  } else if (progressPercent >= 80) {
    teddyQuote = "Incredible work! You are extremely close to unlocking your goal! 🚀";
  } else if (progressPercent >= 50) {
    teddyQuote = "Great job! You're halfway through and getting closer to your goal.";
  } else if (gullak.currentSavings > 0) {
    teddyQuote = "Your savings are safe. Keep adding pennies regularly!";
  } else {
    teddyQuote = "Welcome to Gullak! Set a goal and drop your first coin.";
  }

  return (
    <>
      <style>{`
        @keyframes coin-drop {
          0% { transform: translateY(-200px) scale(0.6); opacity: 0; }
          50% { transform: translateY(40px) scale(1.1); opacity: 1; }
          70% { transform: translateY(20px) scale(0.9); }
          100% { transform: translateY(50px) scale(1); opacity: 0; }
        }
        @keyframes crack-shake {
          0%, 100% { transform: translate(0, 0) rotate(0deg); }
          20%, 60% { transform: translate(-4px, 2px) rotate(-1deg); }
          40%, 80% { transform: translate(4px, -2px) rotate(1deg); }
        }
        .animate-coin-drop {
          animation: coin-drop 1.2s ease-in-out forwards;
        }
        .animate-pot-crack {
          animation: crack-shake 0.5s ease-in-out 2;
        }
      `}</style>

      <PageHeader
        title="Savings Gullak"
        description="A traditional Indian-style digital clay pot savings tracker. Lock assets, set limits, and earn warnings."
        action={
          <Button onClick={() => {
            setGoalVal(gullak.goalAmount.toString());
            setLockDate(gullak.lockedUntil ? gullak.lockedUntil.toDate() : null);
            setGoalOpen(true);
          }} variant="outline" className="rounded-xl border-border bg-card shadow-sm w-full sm:w-auto">
            Setup Goal & Lock
          </Button>
        }
      />

      <div className="space-y-6 select-none">
        {/* Core Dashboard Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Main Visual Arena Card */}
          <Card className="glass-card border-border md:col-span-2 relative flex flex-col items-center justify-center p-6 min-h-[400px]">
            {/* Lock Status overlay indicators */}
            <div className="absolute top-4 left-4 flex gap-2">
              {isLockedCurrently ? (
                <Badge className="bg-red-500/10 text-red-400 border border-red-500/20 text-[9px] font-bold flex items-center gap-1">
                  <Lock className="h-3 w-3" /> LOCKED UNTIL {format(gullak.lockedUntil!.toDate(), "MMM dd, yyyy")}
                </Badge>
              ) : (
                <Badge className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[9px] font-bold flex items-center gap-1">
                  <Unlock className="h-3 w-3" /> UNLOCKED
                </Badge>
              )}
            </div>

            {/* Visual Coin Animation */}
            {animateCoin && (
              <div className="absolute top-[80px] z-20 animate-coin-drop">
                <svg width="30" height="30" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="45" fill="#f59e0b" stroke="#d97706" strokeWidth="6" />
                  <circle cx="50" cy="50" r="28" fill="none" stroke="#d97706" strokeWidth="4" strokeDasharray="6,4" />
                  <text x="50" y="62" fontSize="35" fontWeight="bold" fill="#d97706" textAnchor="middle">₹</text>
                </svg>
              </div>
            )}

            {/* Clay pot graphic SVG */}
            <div className={`relative transition-all duration-300 ${animateCrack ? "animate-pot-crack" : "hover:scale-[1.01]"}`}>
              <svg width="220" height="220" viewBox="0 0 100 100" className="drop-shadow-2xl">
                {/* Clay body gradient definition */}
                <defs>
                  <radialGradient id="clayGrad" cx="45%" cy="45%" r="55%">
                    <stop offset="0%" stopColor="#cd853f" />
                    <stop offset="60%" stopColor="#a0522d" />
                    <stop offset="100%" stopColor="#8b4513" />
                  </radialGradient>
                </defs>
                {/* Pot body */}
                <circle cx="50" cy="56" r="32" fill="url(#clayGrad)" />
                {/* Neck and Rim */}
                <rect x="42" y="20" width="16" height="5" rx="1" fill="#8b4513" />
                <path d="M 44,24 L 41,20 L 59,20 L 56,24 Z" fill="#704214" />
                <path d="M 44,24 L 46,30 L 54,30 L 56,24 Z" fill="#8b4513" />
                {/* Gloss highlights */}
                <ellipse cx="40" cy="42" rx="7" ry="4" fill="#ffebcd" opacity="0.15" transform="rotate(-15 40 42)" />
                {/* Coin Slot */}
                <rect x="42" y="44" width="16" height="3" rx="0.5" fill="#1a0d00" />
                
                {/* Jagged crack animation overlay on withdraw */}
                {animateCrack && (
                  <path
                    d="M 50,44 L 48,50 L 53,55 L 49,62 L 52,70"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="drop-shadow-md"
                  />
                )}
              </svg>
            </div>

            {/* Quick action triggers buttons */}
            <div className="flex gap-4 mt-6 z-10 w-full max-w-[320px]">
              <Button
                onClick={() => handleAction("deposit")}
                className="flex-1 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-xs font-semibold py-2 text-white shadow-sm"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Drop Coin
              </Button>
              <Button
                onClick={() => handleAction("withdrawal")}
                variant="outline"
                className="flex-1 rounded-xl border-border text-xs font-semibold py-2 bg-card/60 hover:bg-accent text-destructive hover:text-destructive shadow-sm"
              >
                <ArrowDownRight className="mr-1.5 h-3.5 w-3.5" /> Withdraw
              </Button>
            </div>
          </Card>

          {/* Teddy Guardian Alert & Statistics Panel */}
          <div className="space-y-6">
            {/* Teddy Guardian Box speaking quotes */}
            <Card className="glass-card border-border p-4 flex flex-col items-center text-center justify-center relative min-h-[190px]">
              {/* Cute SVG Teddy */}
              <svg width="80" height="90" viewBox="0 0 100 110" className="drop-shadow-md">
                {/* Ears */}
                <circle cx="28" cy="36" r="11" fill="#c49a6c" />
                <circle cx="28" cy="36" r="6.5" fill="#deab72" />
                <circle cx="72" cy="36" r="11" fill="#c49a6c" />
                <circle cx="72" cy="36" r="6.5" fill="#deab72" />
                {/* Head */}
                <circle cx="50" cy="56" r="26" fill="#c49a6c" />
                {/* Eyes */}
                <circle cx="41" cy="51" r="3" fill="#1c1c1c" />
                <circle cx="59" cy="51" r="3" fill="#1c1c1c" />
                {/* Snout */}
                <ellipse cx="50" cy="63" rx="9.5" ry="6.5" fill="#e5c199" />
                <polygon points="47,60 53,60 50,64" fill="#1c1c1c" />
                {/* Mouth */}
                <path d="M 48,65 Q 50,67 52,65" fill="none" stroke="#1c1c1c" strokeWidth="1" strokeLinecap="round" />
              </svg>

              {/* Speech balloon */}
              <div className="mt-3 bg-primary/10 border border-primary/20 text-[11px] text-foreground font-semibold px-3.5 py-2.5 rounded-2xl relative max-w-[240px]">
                &quot;{teddyQuote}&quot;
                {/* Bubble triangular tip pointer */}
                <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-primary/10 border-t border-l border-primary/20 rotate-45" style={{ backgroundColor: "#271b2d" }} />
              </div>
            </Card>

            {/* Financial summary goals cards */}
            <Card className="glass-card border-border p-4 space-y-4">
              {/* Gullak values */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Gullak Balance</span>
                <div className="text-xl font-bold text-foreground">{formatCurrency(gullak.currentSavings)}</div>
                <div className="flex items-center justify-between text-[10px] text-muted-foreground mt-1">
                  <span>Goal: {formatCurrency(gullak.goalAmount)}</span>
                  <span>{progressPercent}% Complete</span>
                </div>
              </div>

              {/* Progress visual bar */}
              <Progress value={progressPercent} className="h-2 bg-background/50" indicatorClassName="bg-primary" />

              {/* Outstanding Goal value */}
              <div className="flex justify-between items-center text-xs pt-1 border-t border-border/50">
                <span className="text-muted-foreground">Remaining to Goal:</span>
                <span className="font-bold text-foreground">{formatCurrency(remainingGoal)}</span>
              </div>
            </Card>
          </div>
        </div>

        {/* Transactions timeline log */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <History className="h-4 w-4 text-primary" /> Gullak Savings Ledger
          </h3>

          {displayTransactions.length === 0 ? (
            <Card className="glass-card border-border p-8 text-center text-xs text-muted-foreground">
              No Gullak deposits or withdrawals logged yet.
            </Card>
          ) : (
            <Card className="glass-card border-border overflow-hidden">
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-muted-foreground font-semibold">
                      <th className="p-3">Type</th>
                      <th className="p-3">Amount</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Notes</th>
                      <th className="p-3">Running Balance</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {displayTransactions.map((tx) => {
                      const isPending = (tx as any).isPending;
                      return (
                        <tr key={tx.id} className="hover:bg-accent/25 transition-colors">
                          <td className="p-3 font-semibold capitalize">
                            <span className="flex items-center gap-2">
                              <span className={`h-6 w-6 rounded-lg flex items-center justify-center shrink-0 border ${
                                tx.type === "deposit"
                                  ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                                  : "bg-primary/10 text-primary border-primary/20"
                              }`}>
                                {tx.type === "deposit" ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                              </span>
                              {tx.type}
                            </span>
                          </td>
                          <td className={`p-3 font-bold ${tx.type === "deposit" ? "text-emerald-500" : "text-primary"}`}>
                            {tx.type === "deposit" ? "+" : "-"}{formatCurrency(tx.amount)}
                          </td>
                          <td className="p-3 text-muted-foreground">
                            {format(tx.date.toDate(), "MMM dd, yyyy")}
                          </td>
                          <td className="p-3 max-w-[200px] truncate text-muted-foreground" title={tx.notes}>
                            {tx.notes}
                          </td>
                          <td className="p-3 font-semibold text-foreground">
                            {formatCurrency(tx.runningBalance)}
                          </td>
                          <td className="p-3">
                            <Badge variant="outline" className={`text-[9px] px-1.5 py-0 border select-none ${
                              isPending
                                ? "text-amber-500 bg-amber-500/10 border-amber-500/20 animate-pulse"
                                : "text-emerald-500 bg-emerald-500/10 border-emerald-500/20"
                            }`}>
                              {isPending ? "Pending" : "Synced"}
                            </Badge>
                          </td>
                          <td className="p-3 text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger render={
                                <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" />
                              }>
                                <MoreVertical className="h-3.5 w-3.5 text-muted-foreground" />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-[140px] glass-card">
                                <DropdownMenuItem
                                  onClick={() => handleOpenDetails(tx, tx.runningBalance)}
                                  className="flex items-center gap-2 cursor-pointer text-xs font-semibold"
                                >
                                  <Eye className="h-3.5 w-3.5" /> View Details
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleOpenEdit(tx)}
                                  className="flex items-center gap-2 cursor-pointer text-xs font-semibold"
                                >
                                  <Edit2 className="h-3.5 w-3.5" /> Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleOpenDelete(tx)}
                                  className="flex items-center gap-2 text-destructive cursor-pointer hover:bg-destructive/10 text-xs font-semibold"
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Goal Configuration Modal */}
      <Dialog open={goalOpen} onOpenChange={setGoalOpen}>
        <DialogContent className="sm:max-w-[400px] glass-card border-border">
          <DialogHeader>
            <DialogTitle>Configure Savings Goal & Lock</DialogTitle>
            <DialogDescription>
              Set your target milestones and optionally lock your savings to prevent impulsive withdrawals.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-2">
              <Label htmlFor="goalVal">Savings Goal (INR)</Label>
              <Input
                id="goalVal"
                type="number"
                placeholder="10000.00"
                className="bg-background/50 text-xs"
                value={goalVal}
                onChange={(e) => setGoalVal(e.target.value)}
              />
            </div>
            <div className="space-y-2 flex flex-col">
              <Label>Lock Savings Until (Optional)</Label>
              <div className="flex gap-2 items-center">
                <Popover>
                  <PopoverTrigger render={
                    <Button
                      variant="outline"
                      type="button"
                      className={`flex-1 justify-start text-left font-normal bg-background/50 border-input hover:bg-accent text-xs ${
                        !lockDate && "text-muted-foreground"
                      }`}
                    >
                      <CalendarIcon className="mr-1 h-3.5 w-3.5 shrink-0" />
                      <span>{lockDate ? format(lockDate, "MMM dd, yyyy") : "No lock set"}</span>
                    </Button>
                  } />
                  <PopoverContent className="w-auto p-0 border-border" align="start">
                    <Calendar
                      mode="single"
                      selected={lockDate || undefined}
                      onSelect={(date) => setLockDate(date || null)}
                      className="bg-card text-foreground"
                    />
                  </PopoverContent>
                </Popover>
                {lockDate && (
                  <Button
                    variant="ghost"
                    onClick={() => setLockDate(null)}
                    className="text-xs text-destructive shrink-0"
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setGoalOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveGoal}>Save Settings</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deposit/Withdraw Dialog Modal */}
      <Dialog open={actionType !== null} onOpenChange={() => setActionType(null)}>
        <DialogContent className="sm:max-w-[400px] glass-card border-border">
          <DialogHeader>
            <DialogTitle className="capitalize">{actionType} Money</DialogTitle>
            <DialogDescription>
              {actionType === "deposit"
                ? "Drop coins into your Gullak. This logs an expense record to update balances."
                : "Withdraw savings from Gullak. This logs an income record."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            {/* Amount input */}
            <div className="space-y-2">
              <Label htmlFor="txAmount">Amount (INR)</Label>
              <Input
                id="txAmount"
                type="number"
                placeholder="0.00"
                className="bg-background/50 text-xs"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={submitting}
              />
            </div>

            {/* Description Notes */}
            <div className="space-y-2">
              <Label htmlFor="txNotes">Notes / Purpose</Label>
              <Textarea
                id="txNotes"
                placeholder="e.g. Month 1 FD contribution, buying gifts..."
                className="bg-background/50 resize-none h-16 text-xs"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={submitting}
              />
            </div>

            {/* Emergency Lock Bypass if locked */}
            {actionType === "withdrawal" && isLockedCurrently && (
              <div className="p-3.5 rounded-xl border border-red-500/20 bg-red-500/10 text-red-400 space-y-2">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-500 mt-0.5" />
                  <p className="text-[10px] leading-relaxed">
                    <span className="font-bold">LOCK WARNING:</span> Your savings pot is locked until {format(gullak.lockedUntil!.toDate(), "MMM dd, yyyy")}. To perform this withdrawal, you must consent to an emergency unlock.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="bypassCheck"
                    className="h-3.5 w-3.5 accent-red-500 rounded cursor-pointer"
                    checked={emergencyBypass}
                    onChange={(e) => setEmergencyBypass(e.target.checked)}
                  />
                  <Label htmlFor="bypassCheck" className="text-[9px] text-red-400 font-bold select-none cursor-pointer">
                    I consent to break my lock agreement for this emergency withdrawal.
                  </Label>
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setActionType(null)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              onClick={executeTransaction}
              disabled={
                submitting ||
                (actionType === "withdrawal" && isLockedCurrently && !emergencyBypass)
              }
              className={`min-w-[100px] ${
                actionType === "withdrawal" && isLockedCurrently
                  ? "bg-red-500 text-white hover:bg-red-600"
                  : ""
              }`}
            >
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Confirming...
                </>
              ) : (
                "Confirm"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Transaction Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-[400px] glass-card border-border">
          <DialogHeader>
            <DialogTitle>Edit Gullak Transaction</DialogTitle>
            <DialogDescription>
              Modify the savings logs. This automatically synchronizes with related cash ledger entries.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-2">
              <Label htmlFor="editTxAmount">Amount (INR)</Label>
              <Input
                id="editTxAmount"
                type="number"
                placeholder="0.00"
                className="bg-background/50 text-xs"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2 flex flex-col">
              <Label>Transaction Date</Label>
              <Popover>
                <PopoverTrigger render={
                  <Button
                    variant="outline"
                    type="button"
                    className="w-full justify-start text-left font-normal bg-background/50 border-input hover:bg-accent text-xs"
                    disabled={submitting}
                  >
                    <CalendarIcon className="mr-1 h-3.5 w-3.5 shrink-0" />
                    <span>{format(editDate, "MMM dd, yyyy")}</span>
                  </Button>
                } />
                <PopoverContent className="w-auto p-0 border-border" align="start">
                  <Calendar
                    mode="single"
                    selected={editDate}
                    onSelect={(date) => setEditDate(date || new Date())}
                    className="bg-card text-foreground"
                  />
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-2">
              <Label htmlFor="editTxNotes">Notes / Purpose</Label>
              <Textarea
                id="editTxNotes"
                placeholder="Notes..."
                className="bg-background/50 resize-none h-16 text-xs"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={submitting}>Cancel</Button>
            <Button onClick={handleSaveEdit} disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-[380px] glass-card border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" /> Delete this transaction?
            </DialogTitle>
            <DialogDescription className="text-xs pt-1.5 leading-relaxed">
              This action cannot be undone. Removing this transaction will delete its linked cash ledger record and recalculate Gullak configurations.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setDeleteOpen(false)} disabled={submitting}>Cancel</Button>
            <Button variant="destructive" onClick={handleDeleteConfirm} disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Details Modal */}
      <Dialog open={txDetailsOpen} onOpenChange={setTxDetailsOpen}>
        <DialogContent className="sm:max-w-[400px] glass-card border-border select-none">
          <DialogHeader>
            <DialogTitle>Gullak Transaction Details</DialogTitle>
            <DialogDescription>
              Detailed view of selected savings entry.
            </DialogDescription>
          </DialogHeader>
          {detailTx && (
            <div className="space-y-4 py-2 text-xs">
              <div className="grid grid-cols-2 gap-4 border-b border-border/50 pb-3">
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Transaction Type</span>
                  <p className="font-semibold text-foreground capitalize mt-0.5">{detailTx.type}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Amount</span>
                  <p className={`font-bold mt-0.5 ${detailTx.type === "deposit" ? "text-emerald-500" : "text-primary"}`}>
                    {detailTx.type === "deposit" ? "+" : "-"}{formatCurrency(detailTx.amount)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 border-b border-border/50 pb-3">
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Transaction Date</span>
                  <p className="font-semibold text-foreground mt-0.5">{format(detailTx.date.toDate(), "MMMM dd, yyyy • hh:mm a")}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Running Balance</span>
                  <p className="font-semibold text-foreground mt-0.5">{formatCurrency(detailTx.runningBalance)}</p>
                </div>
              </div>
              <div className="border-b border-border/50 pb-3">
                <span className="text-[10px] font-bold text-muted-foreground uppercase">Notes</span>
                <p className="font-semibold text-foreground mt-0.5 whitespace-pre-wrap leading-relaxed">{detailTx.notes || "N/A"}</p>
              </div>
              {detailTx.updatedAt && (
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Last Updated</span>
                  <p className="font-semibold text-foreground mt-0.5">{format(detailTx.updatedAt.toDate(), "MMMM dd, yyyy • hh:mm a")}</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter className="pt-1">
            <Button variant="outline" className="w-full sm:w-auto" onClick={() => setTxDetailsOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function GullakPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <GullakContent />
    </Suspense>
  );
}
