import { Timestamp } from "firebase/firestore";

// ─── User Profile ────────────────────────────────────────
export interface UserProfile {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  mobile: string;
  age: number;
  gender: string;
  interests: string[];
  photoURL: string;
  avatar?: string;
  fullName?: string;
  preferences?: {
    theme?: string;
    currency?: string;
    notificationsEnabled?: boolean;
  };
  profileCompleted: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ─── Expense ─────────────────────────────────────────────
export type ExpenseCategory =
  | "food"
  | "rent"
  | "travel"
  | "medical"
  | "shopping"
  | "education"
  | "utilities"
  | "entertainment"
  | "other";

export interface Expense {
  id: string;
  amount: number;
  category: ExpenseCategory;
  date: Timestamp;
  notes: string;
  createdAt: Timestamp;
}

// ─── Income ──────────────────────────────────────────────
export type IncomeSource =
  | "salary"
  | "freelancing"
  | "business"
  | "scholarship"
  | "other";

export interface Income {
  id: string;
  amount: number;
  source: IncomeSource;
  date: Timestamp;
  notes: string;
  createdAt: Timestamp;
}

// ─── Budget ──────────────────────────────────────────────
export type BudgetStatus = "safe" | "warning" | "critical" | "exceeded";

export interface Budget {
  id: string;
  userId?: string;
  category: ExpenseCategory;
  limit: number;
  spent: number;
  month: string; // YYYY-MM format
  year?: number;
  monthNumber?: number;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

// ─── Debt ────────────────────────────────────────────────
export type DebtStatus = "pending" | "paid";

export interface Repayment {
  id: string;
  amount: number;
  date: Timestamp;
  principalPortion: number;
  interestPortion: number;
  notes: string;
}

export interface Debt {
  id: string;
  debtName: string;
  personName: string;
  notes: string;
  debtType: string;
  amount: number;
  interestRate: number;
  interestType: "none" | "simple" | "compound";
  repaymentFrequency: "daily" | "weekly" | "monthly" | "quarterly" | "yearly";
  date: Timestamp;
  dueDate: Timestamp;
  status: DebtStatus;
  repayments?: Repayment[];
  createdAt: Timestamp;
}

// ─── Lending ─────────────────────────────────────────────
export type LendStatus = "pending" | "received";

export interface Lend {
  id: string;
  lendName: string;
  personName: string;
  amount: number;
  interestRate: number;
  interestType: "none" | "simple" | "compound";
  repaymentFrequency: "daily" | "weekly" | "monthly" | "quarterly" | "yearly";
  date: Timestamp;
  returnDate: Timestamp;
  notes: string;
  status: LendStatus;
  repayments?: Repayment[];
  createdAt: Timestamp;
}

// ─── Portfolio / Investments ─────────────────────────────
export type AssetCategory =
  | "mutual_fund"
  | "direct_stock"
  | "gov_bond"
  | "lic_policy"
  | "fixed_deposit"
  | "gold"
  | "digital_gold"
  | "etf"
  | "ppf"
  | "nps"
  | "savings_account"
  | "custom";

export interface Asset {
  id: string;
  assetName: string;
  category: AssetCategory;
  investmentAmount: number;
  currentValue: number;
  purchaseDate: Timestamp;
  maturityDate?: Timestamp;
  riskLevel: "low" | "medium" | "high";
  notes: string;
  createdAt: Timestamp;
}

// ─── Gullak / Savings Box ───────────────────────────────
export interface GullakGoal {
  goalAmount: number;
  currentSavings: number;
  lockedUntil?: Timestamp;
}

export interface GullakTransaction {
  id: string;
  amount: number;
  type: "deposit" | "withdrawal";
  date: Timestamp;
  notes: string;
  isDeleted?: boolean;
  linkedLedgerId?: string;
}

// ─── Notification ────────────────────────────────────────
export type NotificationType =
  | "budget_alert"
  | "debt_reminder"
  | "monthly_report"
  | "system";

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  createdAt: Timestamp;
}

// ─── Transaction (unified view) ──────────────────────────
export interface Transaction {
  id: string;
  type: "expense" | "income";
  amount: number;
  categoryOrSource: string;
  date: Timestamp;
  notes: string;
}

// ─── Navigation ──────────────────────────────────────────
export interface NavItem {
  label: string;
  href: string;
  icon: string;
}

// ─── Chart Data ──────────────────────────────────────────
export interface ChartDataPoint {
  name: string;
  value: number;
  fill?: string;
}

export interface MonthlyComparison {
  month: string;
  income: number;
  expense: number;
}

// ─── Report ──────────────────────────────────────────────
export interface ReportData {
  dateRange: {
    start: Date;
    end: Date;
  };
  totalIncome: number;
  totalExpense: number;
  totalSavings: number;
  expenses: Expense[];
  incomes: Income[];
}
