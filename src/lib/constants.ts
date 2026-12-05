import { BillCategory, BillingCycle, ExpenseCategory, IncomeSource, NavItem, WalletType } from "@/types";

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

export const DEFAULT_ESSENTIAL_CATEGORIES: ExpenseCategory[] = [
  "rent",
  "food",
  "medical",
  "utilities",
  "education",
];

// ─── Wallet Types ────────────────────────────────────────
export const WALLET_TYPES: {
  value: WalletType;
  label: string;
  icon: string;
}[] = [
  { value: "savings_account", label: "Savings Account", icon: "🏦" },
  { value: "salary_account", label: "Salary Account", icon: "💼" },
  { value: "upi_wallet", label: "UPI Wallet", icon: "📱" },
  { value: "cash", label: "Cash", icon: "💵" },
  { value: "credit_card", label: "Credit Card", icon: "💳" },
  { value: "other", label: "Other Account", icon: "🪙" },
];

// ─── Billing Cycles ──────────────────────────────────────
export const BILLING_CYCLES: {
  value: BillingCycle;
  label: string;
  months: number;
}[] = [
  { value: "monthly", label: "Monthly", months: 1 },
  { value: "quarterly", label: "Quarterly", months: 3 },
  { value: "half_yearly", label: "Half-Yearly", months: 6 },
  { value: "yearly", label: "Yearly", months: 12 },
];

// ─── Bill Categories ─────────────────────────────────────
export const BILL_CATEGORIES: {
  value: BillCategory;
  label: string;
  icon: string;
  expenseCategory: ExpenseCategory;
}[] = [
  { value: "rent", label: "Rent", icon: "🏠", expenseCategory: "rent" },
  { value: "electricity", label: "Electricity", icon: "⚡", expenseCategory: "utilities" },
  { value: "water", label: "Water", icon: "💧", expenseCategory: "utilities" },
  { value: "internet", label: "Internet / Wi-Fi", icon: "🌐", expenseCategory: "utilities" },
  { value: "mobile", label: "Mobile Recharge", icon: "📱", expenseCategory: "utilities" },
  { value: "credit_card", label: "Credit Card Bill", icon: "💳", expenseCategory: "other" },
  { value: "loan_emi", label: "Loan EMI", icon: "🏛️", expenseCategory: "other" },
  { value: "insurance", label: "Insurance Premium", icon: "🛡️", expenseCategory: "medical" },
  { value: "other", label: "Other Obligation", icon: "🧾", expenseCategory: "other" },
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

// ─── Navigation Items (Grouped) ──────────────────────────
export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "core",
    label: "Core Finance",
    items: [
      { label: "Dashboard", href: "/", icon: "LayoutDashboard", group: "core" },
      { label: "Wallets", href: "/wallets", icon: "Wallet", group: "core" },
      { label: "Expenses", href: "/expenses", icon: "ArrowDownCircle", group: "core" },
      { label: "Income", href: "/income", icon: "ArrowUpCircle", group: "core" },
      { label: "Budgets", href: "/budgets", icon: "Target", group: "core" },
    ],
  },
  {
    id: "planning",
    label: "Obligations & Goals",
    items: [
      { label: "Subscriptions", href: "/subscriptions", icon: "Repeat", group: "planning" },
      { label: "Bills & EMIs", href: "/bills", icon: "Receipt", group: "planning" },
      { label: "Savings Goals", href: "/goals", icon: "Flag", group: "planning" },
      { label: "Emergency Fund", href: "/emergency-fund", icon: "ShieldCheck", group: "planning" },
      { label: "Split Expenses", href: "/splits", icon: "Users", group: "planning" },
    ],
  },
  {
    id: "intelligence",
    label: "AI & Planning Tools",
    items: [
      { label: "AI Assistant", href: "/ai-assistant", icon: "Bot", group: "intelligence" },
      { label: "Cashflow Forecast", href: "/forecast", icon: "LineChart", group: "intelligence" },
      { label: "What-If Simulator", href: "/simulator", icon: "Sliders", group: "intelligence" },
      { label: "Import CSV", href: "/import", icon: "Upload", group: "intelligence" },
    ],
  },
  {
    id: "insights",
    label: "Insights & Archive",
    items: [
      { label: "Analytics", href: "/analytics", icon: "BarChart3", group: "insights" },
      { label: "Calendar", href: "/calendar", icon: "CalendarDays", group: "insights" },
      { label: "Reports", href: "/reports", icon: "FileText", group: "insights" },
      { label: "Yearly Wrapped", href: "/wrapped", icon: "Sparkles", group: "insights" },
      { label: "Challenges", href: "/challenges", icon: "Trophy", group: "insights" },
    ],
  },
  {
    id: "wealth",
    label: "Wealth & Ledger",
    items: [
      { label: "Portfolio", href: "/portfolio", icon: "Briefcase", group: "wealth" },
      { label: "Debts", href: "/debts", icon: "CreditCard", group: "wealth" },
      { label: "Lending", href: "/lending", icon: "Handshake", group: "wealth" },
      { label: "Savings Gullak", href: "/gullak", icon: "PiggyBank", group: "wealth" },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      { label: "Notifications", href: "/notifications", icon: "Bell", group: "system" },
      { label: "Settings", href: "/settings", icon: "Settings", group: "system" },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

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
