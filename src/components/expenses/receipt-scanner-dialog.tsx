"use client";

import { useRef, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import {
  addDocument,
  adjustWalletBalance,
  onSnapshotListener,
} from "@/lib/firebase/firestore";
import { uploadUserAttachment } from "@/lib/firebase/storage";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { SUPPORTED_CURRENCIES } from "@/lib/currency";
import {
  detectDuplicateReceiptExpense,
  ParsedReceiptData,
  parseReceiptText,
} from "@/lib/receipt-parser";
import { toISTCalendarDate } from "@/lib/date-utils";
import { Expense, ExpenseCategory, Wallet } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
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
import { Camera, Upload, Loader2, ScanLine, AlertTriangle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Timestamp } from "firebase/firestore";
import { useEffect } from "react";

interface ReceiptScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingExpenses: Expense[];
}

export function ReceiptScannerDialog({
  open,
  onOpenChange,
  existingExpenses,
}: ReceiptScannerDialogProps) {
  const { user, profile } = useAuthStore();
  const baseCurrency = (profile?.preferences?.currency || "INR").toUpperCase();
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [parsed, setParsed] = useState<ParsedReceiptData | null>(null);

  // Editable reviewed fields (never auto-saved without confirmation)
  const [merchantName, setMerchantName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(baseCurrency);
  const [taxAmount, setTaxAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("other");
  const [dateStr, setDateStr] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState("");
  const [walletId, setWalletId] = useState("");
  const [notes, setNotes] = useState("");
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user || !open) return;
    const unsub = onSnapshotListener(user.uid, "wallets", (docs) => {
      setWallets((docs as Wallet[]).filter((w) => !w.isArchived));
    });
    return () => unsub();
  }, [user, open]);

  const resetState = () => {
    setFile(null);
    setPreviewUrl(null);
    setScanning(false);
    setScanProgress(0);
    setParsed(null);
    setMerchantName("");
    setAmount("");
    setCurrency(baseCurrency);
    setTaxAmount("");
    setCategory("other");
    setDateStr(new Date().toISOString().slice(0, 10));
    setPaymentMethod("");
    setWalletId("");
    setNotes("");
  };

  const handleFileSelect = async (selectedFile: File | undefined) => {
    if (!selectedFile) return;
    if (!selectedFile.type.startsWith("image/")) {
      toast.error("Please upload an image file (JPG, PNG, WebP) for OCR scanning.");
      return;
    }
    if (selectedFile.size > 5 * 1024 * 1024) {
      toast.error("Image must be 5 MB or smaller.");
      return;
    }

    setFile(selectedFile);
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);

    setScanning(true);
    setScanProgress(10);
    try {
      const Tesseract = await import("tesseract.js");
      const result = await Tesseract.recognize(selectedFile, "eng", {
        logger: (m) => {
          if (m.status === "recognizing text" && typeof m.progress === "number") {
            setScanProgress(Math.max(15, Math.round(m.progress * 100)));
          }
        },
      });
      const text = result.data.text || "";
      const extracted = parseReceiptText(text);
      setParsed(extracted);
      setMerchantName(extracted.merchantName || "");
      setAmount(extracted.totalAmount !== null ? String(extracted.totalAmount) : "");
      setCurrency(extracted.currency || baseCurrency);
      setTaxAmount(extracted.taxAmount !== null ? String(extracted.taxAmount) : "");
      setCategory(extracted.suggestedCategory || "other");
      if (extracted.date) {
        setDateStr(extracted.date.toISOString().slice(0, 10));
      }
      setPaymentMethod(extracted.paymentMethod || "");
      const summaryLine =
        extracted.lineItems.length > 0
          ? `Items: ${extracted.lineItems.map((i) => `${i.description} (${i.amount})`).slice(0, 3).join(", ")}`
          : "";
      setNotes(
        [extracted.merchantName, summaryLine].filter(Boolean).join(" • ")
      );
      toast.success("Receipt scanned! Please review and verify all extracted details.");
    } catch (err) {
      console.error("Receipt OCR error:", err);
      toast.error("OCR extraction failed. You can still enter the details manually.");
      setParsed({
        merchantName: "",
        date: null,
        totalAmount: null,
        currency: baseCurrency,
        taxAmount: null,
        lineItems: [],
        suggestedCategory: "other",
        paymentMethod: "",
        rawText: "",
      });
    } finally {
      setScanning(false);
    }
  };

  const duplicateMatch =
    amount && Number(amount) > 0
      ? detectDuplicateReceiptExpense(
          {
            amount: Number(amount),
            date: new Date(`${dateStr}T12:00:00+05:30`),
            merchantName,
          },
          existingExpenses
        )
      : null;

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Please enter a valid positive total amount");
      return;
    }

    setSaving(true);
    try {
      let attachmentMeta = null;
      if (file) {
        try {
          attachmentMeta = await uploadUserAttachment(user.uid, "receipts", file);
        } catch (uploadErr) {
          console.warn("Receipt file upload skipped:", uploadErr);
        }
      }

      const selectedWallet = wallets.find((w) => w.id === walletId);
      const parsedDate = new Date(`${dateStr}T12:00:00+05:30`);
      const safeDate = Number.isNaN(parsedDate.getTime())
        ? new Date()
        : toISTCalendarDate(parsedDate);

      await addDocument(user.uid, "expenses", {
        amount: amt,
        category,
        date: Timestamp.fromDate(safeDate),
        notes: notes.trim() || merchantName.trim() || "Scanned receipt",
        merchantName: merchantName.trim() || null,
        taxAmount: taxAmount ? Number(taxAmount) : null,
        paymentMethod: paymentMethod || null,
        currency,
        originalAmount: amt,
        walletId: selectedWallet?.id || null,
        walletName: selectedWallet?.name || null,
        attachment: attachmentMeta,
      });

      if (selectedWallet?.id) {
        await adjustWalletBalance(user.uid, selectedWallet.id, -amt);
      }

      toast.success("Verified receipt expense saved!");
      resetState();
      onOpenChange(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to save scanned expense");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) resetState();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-[680px] max-h-[90vh] overflow-y-auto premium-dropdown border-border">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="h-5 w-5 text-primary" />
            Smart Receipt Scanner
          </DialogTitle>
          <DialogDescription>
            Upload or capture a receipt image. OCR extracts details for your review — nothing is saved until you confirm.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={uploadInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => handleFileSelect(e.target.files?.[0])}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => handleFileSelect(e.target.files?.[0])}
        />

        <div className="space-y-4">
          {/* Upload / Camera Controls */}
          <div className="grid grid-cols-2 gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => uploadInputRef.current?.click()}
              disabled={scanning || saving}
              className="rounded-xl h-12"
            >
              <Upload className="mr-2 h-4 w-4 text-primary" /> Upload Receipt Image
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => cameraInputRef.current?.click()}
              disabled={scanning || saving}
              className="rounded-xl h-12"
            >
              <Camera className="mr-2 h-4 w-4 text-primary" /> Capture with Camera
            </Button>
          </div>

          {scanning && (
            <div className="p-4 rounded-xl border border-primary/30 bg-primary/5 flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-primary shrink-0" />
              <div className="flex-1">
                <p className="text-xs font-semibold">Running OCR extraction ({scanProgress}%)...</p>
                <p className="text-[11px] text-muted-foreground">
                  Reading merchant, date, totals, taxes, and line items locally.
                </p>
              </div>
            </div>
          )}

          {previewUrl && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Image Preview */}
              <div className="space-y-2">
                <Label className="text-xs">Receipt Preview</Label>
                <div className="rounded-xl border border-border bg-background/50 p-2 max-h-[300px] overflow-auto flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Receipt preview"
                    className="max-h-[280px] w-auto object-contain rounded-lg"
                  />
                </div>
                {parsed?.lineItems && parsed.lineItems.length > 0 && (
                  <div className="p-2.5 rounded-xl border border-border bg-secondary/20 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">
                      Detected Line Items ({parsed.lineItems.length})
                    </p>
                    <div className="max-h-24 overflow-y-auto space-y-0.5 text-[11px]">
                      {parsed.lineItems.map((li, idx) => (
                        <div key={idx} className="flex justify-between gap-2">
                          <span className="truncate">{li.description}</span>
                          <span className="font-mono shrink-0">{li.amount}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Editable Review Form */}
              <form id="receipt-review-form" onSubmit={handleConfirmSave} className="space-y-3">
                {duplicateMatch && (
                  <div className="p-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-500 text-[11px] flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Possible duplicate detected: an expense of {duplicateMatch.amount} already exists on {dateStr}.
                    </span>
                  </div>
                )}

                <div className="space-y-1">
                  <Label className="text-xs">Merchant Name</Label>
                  <Input
                    value={merchantName}
                    onChange={(e) => setMerchantName(e.target.value)}
                    placeholder="Merchant / Store"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1">
                    <Label className="text-xs">Total Amount *</Label>
                    <Input
                      type="number"
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      className="h-9 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Currency</Label>
                    <Select value={currency} onValueChange={(v) => setCurrency(v || baseCurrency)}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <SelectItem key={c.code} value={c.code}>
                            {c.code}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Date *</Label>
                    <Input
                      type="date"
                      value={dateStr}
                      onChange={(e) => setDateStr(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Tax (Optional)</Label>
                    <Input
                      type="number"
                      step="any"
                      value={taxAmount}
                      onChange={(e) => setTaxAmount(e.target.value)}
                      placeholder="0.00"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs flex items-center gap-1">
                      Category
                      {parsed && (
                        <Badge variant="outline" className="text-[9px] px-1 py-0">
                          Suggested
                        </Badge>
                      )}
                    </Label>
                    <Select
                      value={category}
                      onValueChange={(v) => setCategory((v || "other") as ExpenseCategory)}
                    >
                      <SelectTrigger className="h-9 text-xs">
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

                  <div className="space-y-1">
                    <Label className="text-xs">Wallet</Label>
                    <Select value={walletId} onValueChange={(v) => setWalletId(v || "")}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Optional" />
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
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Payment Method & Notes</Label>
                  <Input
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    placeholder="Payment method (UPI, Card, Cash)"
                    className="h-8 text-xs mb-1"
                  />
                  <Textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Notes..."
                    className="h-14 text-xs resize-none"
                  />
                </div>
              </form>
            </div>
          )}
        </div>

        <DialogFooter className="pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              resetState();
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          {previewUrl && (
            <Button
              type="submit"
              form="receipt-review-form"
              disabled={scanning || saving}
            >
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="mr-2 h-4 w-4" />
              )}
              Confirm & Save Expense
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
