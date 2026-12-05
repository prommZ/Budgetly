import { Expense, ExpenseCategory } from "@/types";
import { toSafeDate } from "./date-utils";

export interface ParsedReceiptLineItem {
  description: string;
  amount: number;
}

export interface ParsedReceiptData {
  merchantName: string;
  date: Date | null;
  totalAmount: number | null;
  currency: string;
  taxAmount: number | null;
  lineItems: ParsedReceiptLineItem[];
  suggestedCategory: ExpenseCategory;
  paymentMethod: string;
  rawText: string;
}

const CATEGORY_KEYWORDS: { category: ExpenseCategory; keywords: string[] }[] = [
  {
    category: "food",
    keywords: [
      "restaurant",
      "cafe",
      "coffee",
      "pizza",
      "burger",
      "biryani",
      "swiggy",
      "zomato",
      "blinkit",
      "zepto",
      "instamart",
      "grocery",
      "supermarket",
      "bakery",
      "dhaba",
      "hotel",
      "kitchen",
      "food",
      "dining",
      "starbucks",
      "dominos",
      "mcdonald",
    ],
  },
  {
    category: "medical",
    keywords: [
      "pharmacy",
      "medical",
      "hospital",
      "clinic",
      "apollo",
      "medplus",
      "pharmeasy",
      "1mg",
      "diagnostic",
      "lab",
      "doctor",
      "health",
      "medicine",
      "chemist",
    ],
  },
  {
    category: "travel",
    keywords: [
      "uber",
      "ola",
      "rapido",
      "irctc",
      "indigo",
      "air",
      "flight",
      "petrol",
      "diesel",
      "fuel",
      "shell",
      "hpcl",
      "bpcl",
      "indian oil",
      "metro",
      "toll",
      "fastag",
      "cab",
      "railway",
      "bus",
    ],
  },
  {
    category: "utilities",
    keywords: [
      "electricity",
      "power",
      "water",
      "gas",
      "airtel",
      "jio",
      "vi ",
      "broadband",
      "wifi",
      "internet",
      "recharge",
      "billdesk",
      "bescom",
      "mahavitaran",
      "tata power",
    ],
  },
  {
    category: "shopping",
    keywords: [
      "amazon",
      "flipkart",
      "myntra",
      "ajio",
      "nykaa",
      "decathlon",
      "reliance",
      "dmart",
      "trends",
      "zara",
      "h&m",
      "mall",
      "store",
      "retail",
      "electronics",
      "croma",
    ],
  },
  {
    category: "entertainment",
    keywords: [
      "netflix",
      "spotify",
      "prime",
      "hotstar",
      "bookmyshow",
      "pvr",
      "inox",
      "cinema",
      "movie",
      "gaming",
      "playstation",
      "steam",
    ],
  },
  {
    category: "education",
    keywords: [
      "tuition",
      "udemy",
      "coursera",
      "book",
      "stationery",
      "school",
      "college",
      "university",
      "exam",
      "academy",
    ],
  },
  {
    category: "rent",
    keywords: ["rent", "lease", "maintenance", "society", "nobroker", "housing"],
  },
];

export function suggestCategoryFromText(text: string): ExpenseCategory {
  const lower = (text || "").toLowerCase();
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.category;
    }
  }
  return "other";
}

function detectCurrency(text: string): string {
  if (/₹|\bINR\b|\bRs\.?\b/i.test(text)) return "INR";
  if (/\bAED\b|د\.إ/.test(text)) return "AED";
  if (/\bGBP\b|£/.test(text)) return "GBP";
  if (/\bEUR\b|€/.test(text)) return "EUR";
  if (/\bUSD\b|\$/.test(text)) return "USD";
  return "INR";
}

function detectPaymentMethod(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(upi|gpay|phonepe|paytm|bhim)\b/.test(lower)) return "UPI";
  if (/\b(credit card|visa|mastercard|amex|rupay)\b/.test(lower)) return "Card";
  if (/\b(debit card)\b/.test(lower)) return "Debit Card";
  if (/\b(netbanking|neft|imps|rtgs)\b/.test(lower)) return "NetBanking";
  if (/\b(cash)\b/.test(lower)) return "Cash";
  return "";
}

function parseNumberToken(raw: string): number | null {
  const cleaned = raw.replace(/[₹$€£,\s]/g, "");
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseDateFromText(text: string): Date | null {
  // Match YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    const d = new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
      12,
      0,
      0
    );
    if (!Number.isNaN(d.getTime())) return d;
  }

  // Match DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/\b(0?[1-9]|[12]\d|3[01])[-/](0?[1-9]|1[0-2])[-/](20\d{2}|\d{2})\b/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    const d = new Date(year, month - 1, day, 12, 0, 0);
    if (!Number.isNaN(d.getTime())) return d;
  }

  // Match DD MMM YYYY (e.g. 05 Dec 2026)
  const namedMatch = text.match(
    /\b(0?[1-9]|[12]\d|3[01])\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,]+(20\d{2})\b/i
  );
  if (namedMatch) {
    const d = new Date(`${namedMatch[1]} ${namedMatch[2]} ${namedMatch[3]} 12:00:00`);
    if (!Number.isNaN(d.getTime())) return d;
  }

  return null;
}

export function parseReceiptText(rawText: string): ParsedReceiptData {
  const lines = (rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Merchant name heuristic: first non-numeric, non-generic line
  const merchantName =
    lines.find(
      (line) =>
        line.length >= 3 &&
        !/^(tax invoice|invoice|receipt|bill|welcome|thank you|gstin|date|time|tel|phone)/i.test(
          line
        ) &&
        /[a-zA-Z]{2,}/.test(line)
    ) || "";

  const currency = detectCurrency(rawText);
  const paymentMethod = detectPaymentMethod(rawText);
  const date = parseDateFromText(rawText);
  const suggestedCategory = suggestCategoryFromText(`${merchantName} ${rawText}`);

  let totalAmount: number | null = null;
  let taxAmount: number | null = null;
  const lineItems: ParsedReceiptLineItem[] = [];

  for (const line of lines) {
    const amountMatches = line.match(/(?:₹|Rs\.?|INR|\$|€|£)?\s*\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?/gi);
    const trailingMatch = line.match(/^(.*?)\s+(?:₹|Rs\.?|INR|\$|€|£)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*$/i);

    if (
      totalAmount === null &&
      /\b(grand\s*total|net\s*amount|amount\s*paid|total\s*payable|total\s*amount|bill\s*total|total)\b/i.test(
        line
      ) &&
      !/subtotal/i.test(line) &&
      amountMatches &&
      amountMatches.length > 0
    ) {
      const candidate = parseNumberToken(amountMatches[amountMatches.length - 1]);
      if (candidate !== null) totalAmount = candidate;
      continue;
    }

    if (
      /\b(gst|cgst|sgst|igst|vat|tax)\b/i.test(line) &&
      amountMatches &&
      amountMatches.length > 0
    ) {
      const candidate = parseNumberToken(amountMatches[amountMatches.length - 1]);
      if (candidate !== null) {
        taxAmount = (taxAmount || 0) + candidate;
      }
      continue;
    }

    if (
      trailingMatch &&
      trailingMatch[1].trim().length >= 2 &&
      !/\b(subtotal|total|gst|tax|discount|change|balance|round)\b/i.test(trailingMatch[1])
    ) {
      const itemAmt = parseNumberToken(trailingMatch[2]);
      if (itemAmt !== null && itemAmt < 500000) {
        lineItems.push({
          description: trailingMatch[1].trim().slice(0, 60),
          amount: itemAmt,
        });
      }
    }
  }

  // Fallback total: largest monetary decimal value on receipt
  if (totalAmount === null) {
    const allDecimals = rawText.match(/\b\d[\d,]*\.\d{2}\b/g) || [];
    const parsedNums = allDecimals
      .map((t) => parseNumberToken(t))
      .filter((n): n is number => n !== null && n < 10000000);
    if (parsedNums.length > 0) {
      totalAmount = Math.max(...parsedNums);
    }
  }

  return {
    merchantName: merchantName.slice(0, 80),
    date,
    totalAmount,
    currency,
    taxAmount: taxAmount !== null ? Math.round(taxAmount * 100) / 100 : null,
    lineItems: lineItems.slice(0, 12),
    suggestedCategory,
    paymentMethod,
    rawText,
  };
}

export function detectDuplicateReceiptExpense(
  candidate: { amount: number; date: Date; merchantName?: string },
  existingExpenses: Expense[]
): Expense | null {
  const targetDay = candidate.date.toISOString().slice(0, 10);
  const merchantLower = (candidate.merchantName || "").trim().toLowerCase();

  for (const exp of existingExpenses) {
    const expDate = toSafeDate(exp.date);
    if (!expDate) continue;
    const sameDay = expDate.toISOString().slice(0, 10) === targetDay;
    const sameAmount = Math.abs((Number(exp.amount) || 0) - candidate.amount) < 0.01;
    if (sameDay && sameAmount) {
      if (!merchantLower) return exp;
      const expMerchant = (exp.merchantName || exp.notes || "").toLowerCase();
      if (!expMerchant || expMerchant.includes(merchantLower) || merchantLower.includes(expMerchant)) {
        return exp;
      }
    }
  }
  return null;
}
