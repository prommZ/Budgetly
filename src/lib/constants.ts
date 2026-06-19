import { ExpenseCategory, IncomeSource, NavItem } from "@/types";

// ─── Expense Categories ──────────────────────────────────
export const EXPENSE_CATEGORIES: {
  value: ExpenseCategory;
  label: string;
  icon: string;
  color: string;
}[] = [
  { value: "food", label: "Food", icon: "🍕", color: "#f97316" },
  { value: "rent", label: "Rent", icon: "🏠", color: "#8b5cf6" },
  { value: "travel", label: "Travel", icon: "✈️", color: "#06b6d4" },
  { value: "medical", label: "Medical", icon: "🏥", color: "#ef4444" },
  { value: "shopping", label: "Shopping", icon: "🛍️", color: "#ec4899" },
  { value: "education", label: "Education", icon: "📚", color: "#3b82f6" },
  { value: "utilities", label: "Utilities", icon: "⚡", color: "#eab308" },
  { value: "entertainment", label: "Entertainment", icon: "🎬", color: "#a855f7" },
  { value: "other", label: "Other", icon: "📦", color: "#6b7280" },
];

// ─── Income Sources ──────────────────────────────────────
export const INCOME_SOURCES: {
  value: IncomeSource;
  label: string;
  icon: string;
  color: string;
}[] = [
  { value: "salary", label: "Salary", icon: "💼", color: "#10b981" },
  { value: "freelancing", label: "Freelancing", icon: "💻", color: "#3b82f6" },
  { value: "business", label: "Business", icon: "🏢", color: "#8b5cf6" },
  { value: "scholarship", label: "Scholarship", icon: "🎓", color: "#f59e0b" },
  { value: "other", label: "Other", icon: "💰", color: "#6b7280" },
];

// ─── Budget Thresholds ───────────────────────────────────
export const BUDGET_THRESHOLDS = {
  safe: 80,
  warning: 90,
  critical: 100,
} as const;

// ─── Navigation Items ────────────────────────────────────
export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/", icon: "LayoutDashboard" },
  { label: "Expenses", href: "/expenses", icon: "ArrowDownCircle" },
  { label: "Income", href: "/income", icon: "ArrowUpCircle" },
  { label: "Budgets", href: "/budgets", icon: "Target" },
  { label: "Analytics", href: "/analytics", icon: "BarChart3" },
  { label: "Calendar", href: "/calendar", icon: "CalendarDays" },
  { label: "Reports", href: "/reports", icon: "FileText" },
  { label: "Debts", href: "/debts", icon: "CreditCard" },
  { label: "Lending", href: "/lending", icon: "Handshake" },
  { label: "Portfolio", href: "/portfolio", icon: "Briefcase" },
  { label: "Savings Gullak", href: "/gullak", icon: "PiggyBank" },
  { label: "Notifications", href: "/notifications", icon: "Bell" },
  { label: "Settings", href: "/settings", icon: "Settings" },
];

// ─── Gender Options ──────────────────────────────────────
export const GENDER_OPTIONS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "non-binary", label: "Non-Binary" },
  { value: "prefer-not-to-say", label: "Prefer not to say" },
];

// ─── Interest Options ────────────────────────────────────
export const INTEREST_OPTIONS = [
  "Investing",
  "Saving",
  "Budgeting",
  "Cryptocurrency",
  "Real Estate",
  "Stock Market",
  "Side Hustles",
  "Retirement Planning",
  "Debt Management",
  "Financial Independence",
];

// ─── App Meta ────────────────────────────────────────────
export const APP_NAME = "Budgetly";
export const APP_DESCRIPTION = "Your Personal Finance Operating System";
export const APP_THEME_COLOR = "#ff5b8a";
export const APP_VERSION = "2.0.0";
