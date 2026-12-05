import { Expense, ExpenseCategory, Income, IncomeSource } from "@/types";
import { suggestCategoryFromText } from "./receipt-parser";
import { formatSafeDate, toSafeDate } from "./date-utils";
import { roundAmount } from "./money";

export interface CsvColumnMapping {
  dateCol: string;
  descriptionCol: string;
  debitCol: string;
  creditCol: string;
  amountCol: string;
  typeCol: string;
  balanceCol: string;
}

export interface ParsedImportRow {
  rowIndex: number;
  date: Date;
  dateKey: string;
  description: string;
  kind: "expense" | "income" | "transfer";
  amount: number;
  balance: number | null;
  suggestedCategory: ExpenseCategory;
  suggestedSource: IncomeSource;
  isDuplicate: boolean;
  importHash: string;
  include: boolean;
}

/**
 * Parses a CSV string handling quoted fields and embedded commas/newlines.
 */
export function parseCsvMatrix(csvText: string): { headers: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  const text = (csvText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentCell.trim());
      currentCell = "";
    } else if (ch === "\n") {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  if (rows.length === 0) return { headers: [], rows: [] };
  const headers = rows[0].map((h, idx) => h || `Column_${idx + 1}`);
  return { headers, rows: rows.slice(1) };
}

export function autoDetectCsvMapping(headers: string[]): CsvColumnMapping {
  const findCol = (patterns: RegExp[]): string => {
    for (const p of patterns) {
      const match = headers.find((h) => p.test(h.toLowerCase()));
      if (match) return match;
    }
    return "";
  };

  return {
    dateCol: findCol([/\bdate\b/, /txn.*date/, /value.*date/, /posted/]),
    descriptionCol: findCol([/desc/, /narration/, /particular/, /remark/, /memo/, /details/]),
    debitCol: findCol([/debit/, /withdrawal/, /\bdr\b/, /outflow/]),
    creditCol: findCol([/credit/, /deposit/, /\bcr\b/, /inflow/]),
    amountCol: findCol([/\bamount\b/, /\bamt\b/, /value/]),
    typeCol: findCol([/\btype\b/, /dr\/cr/, /cr\/dr/]),
    balanceCol: findCol([/balance/, /closing/]),
  };
}

export function parseFlexibleIndianDate(raw: string): Date | null {
  const s = (raw || "").trim();
  if (!s) return null;

  // YYYY-MM-DD
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 12, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/.exec(s);
  if (dmy) {
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    const d = new Date(year, Number(dmy[2]) - 1, Number(dmy[1]), 12, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // DD MMM YYYY or DD-MMM-YYYY
  const dmmmy = /^(\d{1,2})[-\s](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-\s,](\d{2,4})/i.exec(s);
  if (dmmmy) {
    let year = Number(dmmmy[3]);
    if (year < 100) year += 2000;
    const parsed = new Date(`${dmmmy[1]} ${dmmmy[2]} ${year} 12:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const fallback = toSafeDate(s);
  return fallback;
}

export function parseInrAmount(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw
    .replace(/[₹$€£,\s]/g, "")
    .replace(/(INR|Rs\.?|Cr|Dr)/gi, "")
    .trim();
  const val = Number.parseFloat(cleaned);
  return Number.isFinite(val) ? roundAmount(val) : 0;
}

function suggestIncomeSource(desc: string): IncomeSource {
  const lower = desc.toLowerCase();
  if (/salary|payroll|stipend/.test(lower)) return "salary";
  if (/freelance|upwork|fiverr|consult/.test(lower)) return "freelancing";
  if (/scholarship|grant/.test(lower)) return "scholarship";
  if (/business|invoice|client|merchant/.test(lower)) return "business";
  return "other";
}

function isLikelyInternalTransfer(desc: string): boolean {
  const lower = desc.toLowerCase();
  return /\b(self\s*transfer|own\s*account|internal\s*transfer|wallet\s*top\s*up|credit\s*card\s*bill\s*payment|neft\s*self)\b/.test(
    lower
  );
}

export function computeImportHash(dateKey: string, amount: number, desc: string): string {
  const normDesc = desc.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60);
  return `${dateKey}_${Math.round(amount * 100)}_${normDesc}`;
}

export function buildImportPreview(params: {
  headers: string[];
  rows: string[][];
  mapping: CsvColumnMapping;
  existingExpenses: Expense[];
  existingIncomes: Income[];
}): ParsedImportRow[] {
  const { headers, rows, mapping, existingExpenses, existingIncomes } = params;
  const idxOf = (col: string) => (col ? headers.indexOf(col) : -1);

  const dateIdx = idxOf(mapping.dateCol);
  const descIdx = idxOf(mapping.descriptionCol);
  const debitIdx = idxOf(mapping.debitCol);
  const creditIdx = idxOf(mapping.creditCol);
  const amountIdx = idxOf(mapping.amountCol);
  const typeIdx = idxOf(mapping.typeCol);
  const balIdx = idxOf(mapping.balanceCol);

  const existingHashes = new Set<string>();
  existingExpenses.forEach((e) => {
    if (e.importHash) existingHashes.add(e.importHash);
    const dk = formatSafeDate(e.date, "yyyy-MM-dd", "");
    if (dk) existingHashes.add(computeImportHash(dk, e.amount, e.notes || e.category));
  });
  existingIncomes.forEach((i) => {
    if (i.importHash) existingHashes.add(i.importHash);
    const dk = formatSafeDate(i.date, "yyyy-MM-dd", "");
    if (dk) existingHashes.add(computeImportHash(dk, i.amount, i.notes || i.source));
  });

  const seenInBatch = new Set<string>();
  const result: ParsedImportRow[] = [];

  rows.forEach((row, rowIndex) => {
    if (dateIdx < 0) return;
    const parsedDate = parseFlexibleIndianDate(row[dateIdx] || "");
    if (!parsedDate) return;

    const description = descIdx >= 0 ? (row[descIdx] || "").trim() : "Bank transaction";
    const debitVal = debitIdx >= 0 ? parseInrAmount(row[debitIdx] || "") : 0;
    const creditVal = creditIdx >= 0 ? parseInrAmount(row[creditIdx] || "") : 0;

    let amount = 0;
    let kind: "expense" | "income" | "transfer" = "expense";

    if (debitVal > 0 && creditVal === 0) {
      amount = debitVal;
      kind = "expense";
    } else if (creditVal > 0 && debitVal === 0) {
      amount = creditVal;
      kind = "income";
    } else if (amountIdx >= 0) {
      const rawAmtStr = row[amountIdx] || "";
      const rawAmt = parseInrAmount(rawAmtStr);
      amount = Math.abs(rawAmt);
      const typeStr = (typeIdx >= 0 ? row[typeIdx] || "" : rawAmtStr).toLowerCase();
      if (/\bcr\b|credit|deposit/.test(typeStr) || rawAmt > 0 && !/\bdr\b|debit/.test(typeStr) && rawAmtStr.startsWith("+")) {
        kind = "income";
      } else if (rawAmt < 0 || /\bdr\b|debit|withdraw/.test(typeStr)) {
        kind = "expense";
      } else {
        kind = "expense";
      }
    }

    if (amount <= 0) return;

    if (isLikelyInternalTransfer(description)) {
      kind = "transfer";
    }

    const dateKey = formatSafeDate(parsedDate, "yyyy-MM-dd", "");
    const importHash = computeImportHash(dateKey, amount, description);
    const isDuplicate = existingHashes.has(importHash) || seenInBatch.has(importHash);
    seenInBatch.add(importHash);

    const balance = balIdx >= 0 && row[balIdx] ? parseInrAmount(row[balIdx]) : null;

    result.push({
      rowIndex,
      date: parsedDate,
      dateKey,
      description,
      kind,
      amount,
      balance,
      suggestedCategory: suggestCategoryFromText(description),
      suggestedSource: suggestIncomeSource(description),
      isDuplicate,
      importHash,
      include: !isDuplicate && kind !== "transfer",
    });
  });

  return result;
}
