import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, formatDistanceToNow } from "date-fns";
import { Timestamp } from "firebase/firestore";
import {
  DateInput,
  toSafeDate,
  toFirestoreTimestamp,
  formatSafeDate,
  formatMonthKeyLabel,
  getISTYearMonth,
  getISTDateParts,
  toISTWallClockDate,
} from "./date-utils";

// ─── Tailwind Class Merger ───────────────────────────────
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ─── Currency Formatter ──────────────────────────────────
export function formatCurrency(
  amount: number,
  currency: string = "INR",
  locale: string = "en-IN"
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

// ─── Compact Number ──────────────────────────────────────
export function formatCompactNumber(num: number): string {
  if (num >= 10000000) return `${(num / 10000000).toFixed(1)}Cr`;
  if (num >= 100000) return `${(num / 100000).toFixed(1)}L`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}

// ─── Date Formatters ─────────────────────────────────────
export function formatDate(date: DateInput): string {
  const d = toSafeDate(date);
  if (!d) return "—";
  const istWall = toISTWallClockDate(d);
  const nowIst = toISTWallClockDate(new Date());
  const sameDay =
    istWall.getFullYear() === nowIst.getFullYear() &&
    istWall.getMonth() === nowIst.getMonth() &&
    istWall.getDate() === nowIst.getDate();
  if (sameDay) return `Today, ${format(istWall, "h:mm a")}`;
  const yesterday = new Date(nowIst);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYest =
    istWall.getFullYear() === yesterday.getFullYear() &&
    istWall.getMonth() === yesterday.getMonth() &&
    istWall.getDate() === yesterday.getDate();
  if (isYest) return `Yesterday, ${format(istWall, "h:mm a")}`;
  return format(istWall, "MMM d, yyyy");
}

export function formatDateShort(date: DateInput): string {
  return formatSafeDate(date, "MMM d");
}

export function formatDateFull(date: DateInput): string {
  return formatSafeDate(date, "MMMM d, yyyy");
}

export function formatRelativeTime(date: DateInput): string {
  const d = toSafeDate(date);
  if (!d) return "—";
  return formatDistanceToNow(d, { addSuffix: true });
}

export function toFirestoreDate(date: DateInput): Timestamp | null {
  return toFirestoreTimestamp(date);
}

// ─── Percentage Calculator ───────────────────────────────
export function calculatePercentage(
  spent: number,
  limit: number
): number {
  if (limit === 0) return 0;
  return Math.round((spent / limit) * 100);
}

// ─── Budget Status ───────────────────────────────────────
export function getBudgetStatus(
  percentage: number
): "safe" | "warning" | "critical" | "exceeded" {
  if (percentage >= 100) return "exceeded";
  if (percentage >= 90) return "critical";
  if (percentage >= 80) return "warning";
  return "safe";
}

export function getBudgetStatusColor(status: string): string {
  switch (status) {
    case "safe":
      return "hsl(var(--success))";
    case "warning":
      return "hsl(var(--warning))";
    case "critical":
      return "hsl(var(--danger))";
    case "exceeded":
      return "hsl(var(--danger))";
    default:
      return "hsl(var(--muted-foreground))";
  }
}

// ─── Greeting ────────────────────────────────────────────
export function getGreeting(): string {
  const { hours: hour } = getISTDateParts(new Date());
  if (hour >= 5 && hour < 12) return "Good Morning";
  if (hour >= 12 && hour < 17) return "Good Afternoon";
  if (hour >= 17 && hour < 21) return "Good Evening";
  return "Good Night";
}

// ─── Month Helpers ───────────────────────────────────────
export function getCurrentMonth(): string {
  return getISTYearMonth().monthKey;
}

export function getMonthLabel(month: string): string {
  return formatMonthKeyLabel(month);
}

// ─── Generate ID ─────────────────────────────────────────
export function generateId(): string {
  return crypto.randomUUID();
}
