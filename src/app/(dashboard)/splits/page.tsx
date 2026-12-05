"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import {
  addDocument,
  deleteDocument,
  onSnapshotListener,
  orderBy,
  setDocument,
  Timestamp,
  updateDocument,
} from "@/lib/firebase/firestore";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { computeGroupBalances, computeSplitShares } from "@/lib/split-logic";
import { formatSafeDate, toISTCalendarDate } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/utils";
import {
  ExpenseCategory,
  SplitExpense,
  SplitGroup,
  SplitMethod,
  SplitParticipant,
  SplitSettlement,
} from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Plus, Users, ArrowRight, CheckCircle2, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function SplitsPage() {
  const { user, profile } = useAuthStore();
  const selfName = profile?.firstName || profile?.username || "You";
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<SplitGroup[]>([]);
  const [splitExpenses, setSplitExpenses] = useState<SplitExpense[]>([]);
  const [settlements, setSettlements] = useState<SplitSettlement[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");

  // Create Group Modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [participantNamesInput, setParticipantNamesInput] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);
  const savingGroupRef = useRef(false);

  // Add Shared Expense Modal
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expTitle, setExpTitle] = useState("");
  const [expTotal, setExpTotal] = useState("");
  const [expCategory, setExpCategory] = useState<ExpenseCategory>("food");
  const [expDateStr, setExpDateStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [paidById, setPaidById] = useState("self");
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("equal");
  const [involvedIds, setInvolvedIds] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [recordMyShareToPersonal, setRecordMyShareToPersonal] = useState(true);
  const [savingExpense, setSavingExpense] = useState(false);
  const savingExpenseRef = useRef(false);

  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshotListener(
      user.uid,
      "split_groups",
      (docs) => {
        const list = docs as SplitGroup[];
        setGroups(list);
        if (list.length > 0) {
          setSelectedGroupId((prev) => prev || list[0].id);
        }
        setLoading(false);
      },
      [orderBy("createdAt", "desc")]
    );
    const u2 = onSnapshotListener(
      user.uid,
      "split_expenses",
      (docs) => setSplitExpenses(docs as SplitExpense[]),
      [orderBy("date", "desc")]
    );
    const u3 = onSnapshotListener(
      user.uid,
      "split_settlements",
      (docs) => setSettlements(docs as SplitSettlement[]),
      [orderBy("date", "desc")]
    );
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || groups[0] || null,
    [groups, selectedGroupId]
  );

  const groupExpenses = useMemo(
    () => (activeGroup ? splitExpenses.filter((e) => e.groupId === activeGroup.id) : []),
    [splitExpenses, activeGroup]
  );

  const groupSettlements = useMemo(
    () => (activeGroup ? settlements.filter((s) => s.groupId === activeGroup.id) : []),
    [settlements, activeGroup]
  );

  const groupBalanceSummary = useMemo(() => {
    if (!activeGroup) return { netBalances: {}, simplifiedDebts: [] };
    return computeGroupBalances(
      activeGroup.participants,
      groupExpenses,
      groupSettlements
    );
  }, [activeGroup, groupExpenses, groupSettlements]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !groupName.trim()) return;
    const extraNames = participantNamesInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const participants: SplitParticipant[] = [
      { id: "self", name: `${selfName} (You)`, isSelf: true },
      ...extraNames.map((n, idx) => ({
        id: `p_${Date.now()}_${idx}`,
        name: n,
        isSelf: false,
      })),
    ];

    if (participants.length < 2) {
      toast.error("Add at least one friend/roommate besides yourself.");
      return;
    }

    if (savingGroupRef.current) return;
    savingGroupRef.current = true;
    setSavingGroup(true);
    try {
      const id = await addDocument(user.uid, "split_groups", {
        userId: user.uid,
        name: groupName.trim(),
        description: groupDesc.trim(),
        participants,
        isArchived: false,
      });
      setSelectedGroupId(id);
      setGroupName("");
      setGroupDesc("");
      setParticipantNamesInput("");
      setGroupModalOpen(false);
      toast.success("Split group created!");
    } catch {
      toast.error("Failed to create split group");
    } finally {
      savingGroupRef.current = false;
      setSavingGroup(false);
    }
  };

  const openAddExpenseModal = () => {
    if (!activeGroup) return;
    setExpTitle("");
    setExpTotal("");
    setExpCategory("food");
    setExpDateStr(new Date().toISOString().slice(0, 10));
    setPaidById(activeGroup.participants[0]?.id || "self");
    setSplitMethod("equal");
    setInvolvedIds(activeGroup.participants.map((p) => p.id));
    setCustomValues({});
    setRecordMyShareToPersonal(true);
    setExpModalOpen(true);
  };

  const handleSaveSharedExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeGroup) return;
    const total = Number(expTotal);
    const involvedParticipants = activeGroup.participants.filter((p) =>
      involvedIds.includes(p.id)
    );

    const numericMap: Record<string, number> = {};
    involvedParticipants.forEach((p) => {
      numericMap[p.id] = Number(customValues[p.id] || 0);
    });

    const computed = computeSplitShares({
      totalAmount: total,
      method: splitMethod,
      participants: involvedParticipants,
      customAmounts: splitMethod === "custom" ? numericMap : undefined,
      percentages: splitMethod === "percentage" ? numericMap : undefined,
      shares: splitMethod === "shares" ? numericMap : undefined,
    });

    if (!computed.valid) {
      toast.error(computed.error || "Invalid split configuration");
      return;
    }

    const selfParticipant = activeGroup.participants.find((p) => p.isSelf) || activeGroup.participants[0];
    const userShare =
      computed.shares.find((s) => s.participantId === selfParticipant.id)?.amount || 0;

    if (savingExpenseRef.current) return;
    savingExpenseRef.current = true;
    setSavingExpense(true);
    try {
      const expDate = toISTCalendarDate(new Date(`${expDateStr}T12:00:00+05:30`));
      const splitDocId = await addDocument(user.uid, "split_expenses", {
        userId: user.uid,
        groupId: activeGroup.id,
        title: expTitle.trim() || "Shared Expense",
        totalAmount: total,
        date: Timestamp.fromDate(expDate),
        category: expCategory,
        paidByParticipantId: paidById,
        splitMethod,
        shares: computed.shares,
        userShareAmount: userShare,
      });

      // Only record the user's ACTUAL share (never the full group total) to personal expenses if checked
      if (recordMyShareToPersonal && userShare > 0) {
        const personalExpenseId = `splitshare_${splitDocId}`;
        await setDocument(
          user.uid,
          "expenses",
          personalExpenseId,
          {
            amount: userShare,
            category: expCategory,
            date: Timestamp.fromDate(expDate),
            notes: `My share (${activeGroup.name}): ${expTitle.trim()} (total ${formatCurrency(total)})`,
            splitExpenseId: splitDocId,
            createdAt: Timestamp.now(),
          },
          false
        );
        await updateDocument(user.uid, "split_expenses", splitDocId, {
          recordedPersonalExpenseId: personalExpenseId,
        });
      }

      toast.success("Shared expense added!");
      setExpModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to save shared expense");
    } finally {
      savingExpenseRef.current = false;
      setSavingExpense(false);
    }
  };

  const handleSettleEdge = async (edge: {
    fromId: string;
    fromName: string;
    toId: string;
    toName: string;
    amount: number;
  }) => {
    if (!user || !activeGroup) return;
    const settlementKey = `settle_${activeGroup.id}_${edge.fromId}_${edge.toId}_${Math.round(
      edge.amount * 100
    )}_${new Date().toISOString().slice(0, 10)}`;

    // Deduplicate against existing completed settlements with same key
    if (groupSettlements.some((s) => s.settlementKey === settlementKey)) {
      toast.info("This settlement is already recorded today.");
      return;
    }

    try {
      await setDocument(
        user.uid,
        "split_settlements",
        settlementKey,
        {
          userId: user.uid,
          groupId: activeGroup.id,
          fromParticipantId: edge.fromId,
          fromName: edge.fromName,
          toParticipantId: edge.toId,
          toName: edge.toName,
          amount: edge.amount,
          date: Timestamp.now(),
          status: "completed",
          settlementKey,
          notes: "Marked settled",
          createdAt: Timestamp.now(),
        },
        false
      );
      toast.success(
        `Recorded settlement: ${edge.fromName} paid ${edge.toName} ${formatCurrency(edge.amount)}`
      );
    } catch {
      toast.error("Failed to record settlement");
    }
  };

  return (
    <>
      <PageHeader
        title="Split Expense Manager"
        description="Split trips, rent, and shared bills with friends. Only your actual personal share affects personal spending reports."
        action={
          <div className="flex flex-wrap gap-2">
            {activeGroup && (
              <ModuleExportButtons
                testIdPrefix="splits"
                buildTable={() => ({
                  title: `Split Ledger — ${activeGroup.name}`,
                  subtitle: "Shared expenses, personal share, and net balances",
                  userName: profile?.fullName || user?.email || selfName,
                  periodLabel: activeGroup.name,
                  summaryMetrics: [
                    { label: "Shared Expenses", value: `${groupExpenses.length}` },
                    {
                      label: "Total Group Spend",
                      value: `${groupExpenses.reduce((s, e) => s + (Number(e.totalAmount) || 0), 0)}`,
                      numericAmount: groupExpenses.reduce((s, e) => s + (Number(e.totalAmount) || 0), 0),
                    },
                  ],
                  headers: ["Date (IST)", "Description", "Method", "Total (INR)", "Your Share (INR)"],
                  rows: groupExpenses.map((e) => [
                    formatSafeDate(e.date, "yyyy-MM-dd"),
                    e.title,
                    e.splitMethod,
                    e.totalAmount,
                    e.userShareAmount ?? 0,
                  ]),
                  filenamePrefix: "budgetly_splits",
                })}
              />
            )}
            <Button
              variant="outline"
              onClick={() => setGroupModalOpen(true)}
              data-testid="splits-new-group-btn"
              className="rounded-xl"
            >
              <Plus className="mr-1.5 h-4 w-4 text-primary" /> New Group
            </Button>
            {activeGroup && (
              <Button onClick={openAddExpenseModal} data-testid="splits-add-expense-btn" className="rounded-xl bg-primary">
                <Plus className="mr-1.5 h-4 w-4" /> Add Shared Expense
              </Button>
            )}
          </div>
        }
      />

      {loading ? (
        <ListSkeleton rows={6} />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No split groups yet"
          description="Create a group for roommates, trips, or outings to split expenses equally, by custom amounts, percentages, or shares."
          actionLabel="Create First Group"
          onAction={() => setGroupModalOpen(true)}
        />
      ) : (
        <div className="space-y-6">
          {/* Group Selector Tabs */}
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => (
              <Button
                key={g.id}
                size="sm"
                variant={activeGroup?.id === g.id ? "default" : "outline"}
                onClick={() => setSelectedGroupId(g.id)}
                className="rounded-xl text-xs"
              >
                <Users className="mr-1.5 h-3.5 w-3.5" />
                {g.name} ({g.participants.length})
              </Button>
            ))}
          </div>

          {activeGroup && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Balances & Simplified Settlements */}
              <div className="space-y-4">
                <Card className="glass-card border-border">
                  <CardHeader>
                    <CardTitle className="text-sm">Individual Net Balances</CardTitle>
                    <CardDescription className="text-xs">
                      Positive = owed back • Negative = owes group
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2.5 text-xs">
                    {activeGroup.participants.map((p) => {
                      const bal = groupBalanceSummary.netBalances[p.id] || 0;
                      return (
                        <div key={p.id} className="flex items-center justify-between">
                          <span className="font-medium">{p.name}</span>
                          <span
                            className={`font-bold ${
                              bal > 0
                                ? "text-emerald-500"
                                : bal < 0
                                ? "text-primary"
                                : "text-muted-foreground"
                            }`}
                          >
                            {bal > 0 ? `+${formatCurrency(bal)}` : formatCurrency(bal)}
                          </span>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>

                <Card className="glass-card border-border">
                  <CardHeader>
                    <CardTitle className="text-sm">Suggested Settlements</CardTitle>
                    <CardDescription className="text-xs">
                      Minimal transfers to settle all group balances.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {groupBalanceSummary.simplifiedDebts.length === 0 ? (
                      <p className="text-xs text-emerald-500 font-medium text-center py-4">
                        All settled up! Zero outstanding balances.
                      </p>
                    ) : (
                      groupBalanceSummary.simplifiedDebts.map((edge, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl border border-border bg-secondary/20 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold flex items-center gap-1 truncate">
                              {edge.fromName}
                              <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
                              {edge.toName}
                            </span>
                            <span className="font-bold text-primary shrink-0">
                              {formatCurrency(edge.amount)}
                            </span>
                          </div>
                          <Button
                            size="xs"
                            variant="outline"
                            className="w-full rounded-lg text-[11px]"
                            onClick={() => handleSettleEdge(edge)}
                          >
                            <CheckCircle2 className="mr-1 h-3 w-3 text-emerald-500" />
                            Mark Settled
                          </Button>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Shared Expenses & Settlement Log */}
              <div className="lg:col-span-2 space-y-4">
                <Card className="glass-card border-border">
                  <CardHeader>
                    <CardTitle className="text-sm">Shared Expenses ({groupExpenses.length})</CardTitle>
                    <CardDescription className="text-xs">
                      {activeGroup.description || "Group shared ledger"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-0 divide-y divide-border/60">
                    {groupExpenses.length === 0 ? (
                      <p className="py-10 text-center text-xs text-muted-foreground">
                        No shared expenses in this group yet.
                      </p>
                    ) : (
                      groupExpenses.map((exp) => {
                        const payer = activeGroup.participants.find(
                          (p) => p.id === exp.paidByParticipantId
                        );
                        return (
                          <div key={exp.id} className="p-4 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-semibold truncate">{exp.title}</p>
                                <Badge variant="outline" className="text-[9px] capitalize">
                                  {exp.splitMethod}
                                </Badge>
                              </div>
                              <p className="text-[11px] text-muted-foreground">
                                Paid by <span className="font-medium">{payer?.name || "Member"}</span> •{" "}
                                {formatSafeDate(exp.date, "MMM dd, yyyy")} • Your share:{" "}
                                <span className="text-foreground font-semibold">
                                  {formatCurrency(exp.userShareAmount)}
                                </span>
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-sm font-bold text-primary">
                                {formatCurrency(exp.totalAmount)}
                              </span>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-destructive"
                                onClick={() => user && deleteDocument(user.uid, "split_expenses", exp.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>

                {groupSettlements.length > 0 && (
                  <Card className="glass-card border-border">
                    <CardHeader>
                      <CardTitle className="text-sm">Completed Settlements</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0 divide-y divide-border/60">
                      {groupSettlements.map((s) => (
                        <div key={s.id} className="px-4 py-3 flex items-center justify-between text-xs">
                          <span>
                            <strong>{s.fromName}</strong> paid <strong>{s.toName}</strong> •{" "}
                            <span className="text-muted-foreground">
                              {formatSafeDate(s.date, "MMM dd, yyyy")}
                            </span>
                          </span>
                          <Badge className="bg-emerald-500/15 text-emerald-500 border-none">
                            {formatCurrency(s.amount)}
                          </Badge>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Group Modal */}
      <Dialog open={groupModalOpen} onOpenChange={setGroupModalOpen}>
        <DialogContent className="sm:max-w-[440px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>Create Split Group</DialogTitle>
            <DialogDescription>
              You ({selfName}) are automatically included. Add friends or roommates below.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateGroup} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Group Name *</Label>
              <Input
                data-testid="split-group-name-input"
                placeholder="Goa Trip, Flat 402 Roommates"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Other Participants (comma-separated) *</Label>
              <Input
                data-testid="split-group-members-input"
                placeholder="Rahul, Ananya, Kabir"
                value={participantNamesInput}
                onChange={(e) => setParticipantNamesInput(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description (Optional)</Label>
              <Input
                placeholder="Weekend hotel & food expenses"
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setGroupModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" data-testid="split-group-submit" disabled={savingGroup}>
                {savingGroup ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Create Group
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Shared Expense Modal */}
      <Dialog open={expModalOpen} onOpenChange={setExpModalOpen}>
        <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>Add Shared Expense — {activeGroup?.name}</DialogTitle>
            <DialogDescription>
              Choose who paid, who participated, and how to split the bill.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSharedExpense} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Description *</Label>
                <Input
                  data-testid="split-expense-title-input"
                  placeholder="Hotel Booking, Dinner"
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Total Amount (INR) *</Label>
                <Input
                  data-testid="split-expense-amount-input"
                  type="number"
                  step="any"
                  placeholder="3000"
                  value={expTotal}
                  onChange={(e) => setExpTotal(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label>Paid By</Label>
                <Select value={paidById} onValueChange={(v) => setPaidById(v || "self")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {activeGroup?.participants.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={expCategory}
                  onValueChange={(v) => setExpCategory(v as ExpenseCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.icon} {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input
                  type="date"
                  value={expDateStr}
                  onChange={(e) => setExpDateStr(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Split Method</Label>
              <Select value={splitMethod} onValueChange={(v) => setSplitMethod(v as SplitMethod)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="equal">Split Equally</SelectItem>
                  <SelectItem value="custom">Custom Exact Amounts</SelectItem>
                  <SelectItem value="percentage">By Percentage (%)</SelectItem>
                  <SelectItem value="shares">By Shares (e.g. 2x, 1x)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="p-3 rounded-xl border border-border bg-secondary/20 space-y-2">
              <Label className="text-xs">Participants & Split Allocation</Label>
              {activeGroup?.participants.map((p) => {
                const checked = involvedIds.includes(p.id);
                return (
                  <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        className="accent-primary"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setInvolvedIds((prev) => [...prev, p.id]);
                          else setInvolvedIds((prev) => prev.filter((id) => id !== p.id));
                        }}
                      />
                      <span>{p.name}</span>
                    </label>
                    {checked && splitMethod !== "equal" && (
                      <Input
                        type="number"
                        step="any"
                        className="w-28 h-7 text-xs"
                        placeholder={
                          splitMethod === "percentage"
                            ? "%"
                            : splitMethod === "shares"
                            ? "Shares"
                            : "Amount"
                        }
                        value={customValues[p.id] || ""}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                className="accent-primary"
                checked={recordMyShareToPersonal}
                onChange={(e) => setRecordMyShareToPersonal(e.target.checked)}
              />
              Record ONLY my personal share in Personal Expenses (prevents double-counting group total)
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setExpModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" data-testid="split-expense-submit" disabled={savingExpense}>
                {savingExpense ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save Shared Expense
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
