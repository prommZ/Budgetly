"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import {
  adjustWalletBalance,
  onSnapshotListener,
  setDocument,
  Timestamp,
} from "@/lib/firebase/firestore";
import { EXPENSE_CATEGORIES, INCOME_SOURCES } from "@/lib/constants";
import {
  autoDetectCsvMapping,
  buildImportPreview,
  CsvColumnMapping,
  parseCsvMatrix,
  ParsedImportRow,
} from "@/lib/csv-import";
import { toISTCalendarDate } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/utils";
import { Expense, ExpenseCategory, Income, IncomeSource, Wallet } from "@/types";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Upload, CheckCircle2, AlertTriangle, Loader2, XCircle, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";

export default function CsvImportPage() {
  const { user } = useAuthStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [existingExpenses, setExistingExpenses] = useState<Expense[]>([]);
  const [existingIncomes, setExistingIncomes] = useState<Income[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);

  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<CsvColumnMapping>({
    dateCol: "",
    descriptionCol: "",
    debitCol: "",
    creditCol: "",
    amountCol: "",
    typeCol: "",
    balanceCol: "",
  });
  const [targetWalletId, setTargetWalletId] = useState("");
  const [overrides, setOverrides] = useState<
    Record<
      number,
      {
        include?: boolean;
        kind?: "expense" | "income" | "transfer";
        category?: ExpenseCategory;
        source?: IncomeSource;
      }
    >
  >({});
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<{
    expensesImported: number;
    incomesImported: number;
    skippedDuplicatesOrTransfers: number;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    const u1 = onSnapshotListener(user.uid, "expenses", (d) =>
      setExistingExpenses(d as Expense[])
    );
    const u2 = onSnapshotListener(user.uid, "income", (d) =>
      setExistingIncomes(d as Income[])
    );
    const u3 = onSnapshotListener(user.uid, "wallets", (d) =>
      setWallets((d as Wallet[]).filter((w) => !w.isArchived))
    );
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setImportSummary(null);
    setOverrides({});

    try {
      if (file.name.toLowerCase().endsWith(".xlsx") || file.name.toLowerCase().endsWith(".xls")) {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const csvText = XLSX.utils.sheet_to_csv(sheet);
        const parsed = parseCsvMatrix(csvText);
        setHeaders(parsed.headers);
        setRawRows(parsed.rows);
        setMapping(autoDetectCsvMapping(parsed.headers));
      } else {
        const text = await file.text();
        const parsed = parseCsvMatrix(text);
        setHeaders(parsed.headers);
        setRawRows(parsed.rows);
        setMapping(autoDetectCsvMapping(parsed.headers));
      }
      toast.success(`Loaded "${file.name}". Review column mappings below.`);
    } catch (err) {
      console.error(err);
      toast.error("Failed to parse statement file. Ensure it is a valid CSV or Excel sheet.");
    }
  };

  const previewRows: ParsedImportRow[] = useMemo(() => {
    if (headers.length === 0 || rawRows.length === 0) return [];
    const base = buildImportPreview({
      headers,
      rows: rawRows,
      mapping,
      existingExpenses,
      existingIncomes,
    });
    return base.map((r) => {
      const ov = overrides[r.rowIndex];
      if (!ov) return r;
      return {
        ...r,
        include: ov.include !== undefined ? ov.include : r.include,
        kind: ov.kind || r.kind,
        suggestedCategory: ov.category || r.suggestedCategory,
        suggestedSource: ov.source || r.suggestedSource,
      };
    });
  }, [headers, rawRows, mapping, existingExpenses, existingIncomes, overrides]);

  const selectedRows = previewRows.filter((r) => r.include && r.kind !== "transfer");

  const handleConfirmImport = async () => {
    if (!user || selectedRows.length === 0) return;
    setImporting(true);
    try {
      const selectedWallet = wallets.find((w) => w.id === targetWalletId);
      let expCount = 0;
      let incCount = 0;
      let walletNetDelta = 0;

      for (const row of selectedRows) {
        const safeId = `imp_${row.importHash.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 90)}`;
        const istDate = toISTCalendarDate(row.date);

        if (row.kind === "expense") {
          await setDocument(
            user.uid,
            "expenses",
            safeId,
            {
              amount: row.amount,
              category: row.suggestedCategory,
              date: Timestamp.fromDate(istDate),
              notes: row.description,
              walletId: selectedWallet?.id || null,
              walletName: selectedWallet?.name || null,
              importHash: row.importHash,
              createdAt: Timestamp.now(),
            },
            false
          );
          expCount += 1;
          walletNetDelta -= row.amount;
        } else if (row.kind === "income") {
          await setDocument(
            user.uid,
            "income",
            safeId,
            {
              amount: row.amount,
              source: row.suggestedSource,
              date: Timestamp.fromDate(istDate),
              notes: row.description,
              walletId: selectedWallet?.id || null,
              walletName: selectedWallet?.name || null,
              importHash: row.importHash,
              createdAt: Timestamp.now(),
            },
            false
          );
          incCount += 1;
          walletNetDelta += row.amount;
        }
      }

      if (selectedWallet?.id && walletNetDelta !== 0) {
        await adjustWalletBalance(user.uid, selectedWallet.id, walletNetDelta);
      }

      setImportSummary({
        expensesImported: expCount,
        incomesImported: incCount,
        skippedDuplicatesOrTransfers: previewRows.length - selectedRows.length,
      });
      toast.success(`Imported ${expCount} expenses and ${incCount} income entries!`);
    } catch (err) {
      console.error(err);
      toast.error("Import failed partway. Duplicate protection ensures safe retry.");
    } finally {
      setImporting(false);
    }
  };

  const handleCancel = () => {
    setFileName("");
    setHeaders([]);
    setRawRows([]);
    setOverrides({});
    setImportSummary(null);
  };

  return (
    <>
      <PageHeader
        title="Bank Statement & CSV Import"
        description="Upload CSV or Excel bank statements, map columns, detect duplicates and internal transfers, and import cleanly. We never ask for bank credentials, PINs, or OTPs."
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls,text/csv"
        className="hidden"
        onChange={(e) => handleFileUpload(e.target.files?.[0])}
      />

      <div className="space-y-6">
        {/* Upload Card */}
        <Card className="glass-card border-border">
          <CardContent className="p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <FileSpreadsheet className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold">
                  {fileName ? `Loaded: ${fileName}` : "Upload Bank Statement (CSV / XLSX)"}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Supports Indian date formats (DD/MM/YYYY, DD-MMM-YYYY), INR commas, separate Debit/Credit or single Amount columns.
                </p>
              </div>
            </div>
            <div className="flex gap-2 w-full sm:w-auto">
              {headers.length > 0 && (
                <Button variant="outline" onClick={handleCancel} className="rounded-xl">
                  <XCircle className="mr-1.5 h-4 w-4" /> Cancel
                </Button>
              )}
              <Button
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl bg-primary flex-1 sm:flex-initial"
              >
                <Upload className="mr-2 h-4 w-4" /> Choose File
              </Button>
            </div>
          </CardContent>
        </Card>

        {importSummary && (
          <Card className="glass-card border-emerald-500/30 bg-emerald-500/5 p-5">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-500 shrink-0" />
              <div className="text-xs space-y-0.5">
                <p className="font-bold text-sm text-emerald-500">Import Completed</p>
                <p>
                  Imported {importSummary.expensesImported} expenses and{" "}
                  {importSummary.incomesImported} income records. Skipped{" "}
                  {importSummary.skippedDuplicatesOrTransfers} duplicates or internal transfers.
                </p>
              </div>
            </div>
          </Card>
        )}

        {/* Column Mapping */}
        {headers.length > 0 && (
          <Card className="glass-card border-border">
            <CardHeader>
              <CardTitle className="text-sm">Column Mapping & Target Wallet</CardTitle>
              <CardDescription className="text-xs">
                Verify or adjust how CSV columns map to Budgetly fields.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  { key: "dateCol", label: "Date Column *" },
                  { key: "descriptionCol", label: "Description / Narration" },
                  { key: "debitCol", label: "Debit / Withdrawal" },
                  { key: "creditCol", label: "Credit / Deposit" },
                  { key: "amountCol", label: "Single Amount (if no Debit/Credit)" },
                  { key: "typeCol", label: "Type (Dr/Cr)" },
                  { key: "balanceCol", label: "Balance (Optional)" },
                ] as const
              ).map((field) => (
                <div key={field.key} className="space-y-1">
                  <Label className="text-[11px]">{field.label}</Label>
                  <Select
                    value={mapping[field.key] || ""}
                    onValueChange={(v) =>
                      setMapping((prev) => ({ ...prev, [field.key]: v || "" }))
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Unmapped" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">Unmapped</SelectItem>
                      {headers.map((h) => (
                        <SelectItem key={h} value={h}>
                          {h}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}

              <div className="space-y-1">
                <Label className="text-[11px]">Link to Wallet (Optional)</Label>
                <Select value={targetWalletId} onValueChange={(v) => setTargetWalletId(v || "")}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">None</SelectItem>
                    {wallets.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Preview Table */}
        {previewRows.length > 0 && (
          <Card className="glass-card border-border">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-sm">
                  Transaction Preview ({selectedRows.length} selected of {previewRows.length} parsed)
                </CardTitle>
                <CardDescription className="text-xs">
                  Duplicates and internal transfers are automatically unchecked. Adjust categories before importing.
                </CardDescription>
              </div>
              <Button
                onClick={handleConfirmImport}
                disabled={importing || selectedRows.length === 0}
                className="rounded-xl bg-primary"
              >
                {importing ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                )}
                Import {selectedRows.length} Transactions
              </Button>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-muted/60 text-muted-foreground border-y border-border">
                    <th className="p-3">Include</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Description</th>
                    <th className="p-3">Kind</th>
                    <th className="p-3">Category / Source</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {previewRows.slice(0, 100).map((row) => (
                    <tr key={row.rowIndex} className="hover:bg-accent/20">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          className="accent-primary"
                          checked={row.include}
                          disabled={row.isDuplicate}
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [row.rowIndex]: {
                                ...prev[row.rowIndex],
                                include: e.target.checked,
                              },
                            }))
                          }
                        />
                      </td>
                      <td className="p-3 whitespace-nowrap">{row.dateKey}</td>
                      <td className="p-3 max-w-[220px] truncate" title={row.description}>
                        {row.description}
                      </td>
                      <td className="p-3">
                        <Select
                          value={row.kind}
                          onValueChange={(v) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [row.rowIndex]: {
                                ...prev[row.rowIndex],
                                kind: v as any,
                              },
                            }))
                          }
                        >
                          <SelectTrigger className="h-7 w-[105px] text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="expense">Expense</SelectItem>
                            <SelectItem value="income">Income</SelectItem>
                            <SelectItem value="transfer">Transfer</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="p-3">
                        {row.kind === "expense" ? (
                          <Select
                            value={row.suggestedCategory}
                            onValueChange={(v) =>
                              setOverrides((prev) => ({
                                ...prev,
                                [row.rowIndex]: {
                                  ...prev[row.rowIndex],
                                  category: v as ExpenseCategory,
                                },
                              }))
                            }
                          >
                            <SelectTrigger className="h-7 w-[130px] text-[11px]">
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
                        ) : row.kind === "income" ? (
                          <Select
                            value={row.suggestedSource}
                            onValueChange={(v) =>
                              setOverrides((prev) => ({
                                ...prev,
                                [row.rowIndex]: {
                                  ...prev[row.rowIndex],
                                  source: v as IncomeSource,
                                },
                              }))
                            }
                          >
                            <SelectTrigger className="h-7 w-[130px] text-[11px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {INCOME_SOURCES.map((s) => (
                                <SelectItem key={s.value} value={s.value}>
                                  {s.icon} {s.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <span className="text-muted-foreground">Ignored Transfer</span>
                        )}
                      </td>
                      <td className="p-3">
                        {row.isDuplicate ? (
                          <Badge variant="outline" className="text-[9px] text-amber-500 border-amber-500/30 gap-1">
                            <AlertTriangle className="h-2.5 w-2.5" /> Duplicate
                          </Badge>
                        ) : row.kind === "transfer" ? (
                          <Badge variant="outline" className="text-[9px]">Internal Transfer</Badge>
                        ) : (
                          <Badge className="bg-emerald-500/15 text-emerald-500 border-none text-[9px]">
                            Ready
                          </Badge>
                        )}
                      </td>
                      <td
                        className={`p-3 text-right font-bold whitespace-nowrap ${
                          row.kind === "income" ? "text-emerald-500" : "text-primary"
                        }`}
                      >
                        {formatCurrency(row.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
