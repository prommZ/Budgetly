import { Timestamp } from "firebase/firestore";

// ─── User Profile ────────────────────────────────────────
export interface NotificationPreferences {
  billReminders?: boolean;
  emiReminders?: boolean;
  subscriptionRenewals?: boolean;
  budgetAlerts?: boolean;
  unusualSpending?: boolean;
  goalMilestones?: boolean;
  challengeUpdates?: boolean;
  monthlySummaries?: boolean;
  spendingSurgeThresholdPercent?: number; // default 30
  unusualMultiplier?: number; // default 2.5
}

export interface UserPreferences {
  theme?: string;
  currency?: string;
  timezone?: string;
  notificationsEnabled?: boolean;
  monthlySavingsTarget?: number;
  essentialCategories?: ExpenseCategory[];
  budgetCarryForwardDefault?: boolean;
  defaultReminderDays?: number[];
  notificationPreferences?: NotificationPreferences;
  aiAssistantEnabled?: boolean;
  aiIncludeGoalsAndDebts?: boolean;
  privacyHideBalancesOnCards?: boolean;
  privacyShareableAnonymized?: boolean;
  reportingIncludeZeroCategories?: boolean;
}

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
  preferences?: UserPreferences;
  profileCompleted: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ─── Attachment Metadata ─────────────────────────────────
export interface AttachmentMeta {
  url: string;
  path: string;
  name: string;
  mimeType: string;
  size: number;
  uploadedAt?: Timestamp;
}

// ─── Wallet & Transfers ──────────────────────────────────
export type WalletType =
  | "cash"
  | "savings_account"
  | "salary_account"
  | "upi_wallet"
  | "credit_card"
  | "other";

export interface Wallet {
  id: string;
  userId?: string;
  name: string;
  type: WalletType;
  currency: string;
  startingBalance: number;
  currentBalance: number;
  creditLimit?: number;
  institution?: string;
  color?: string;
  isArchived?: boolean;
  isDefault?: boolean;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

export interface WalletTransfer {
  id: string;
  userId?: string;
  fromWalletId: string;
  fromWalletName: string;
  toWalletId: string;
  toWalletName: string;
  amount: number;
  currency: string;
  date: Timestamp;
  notes?: string;
  linkedTransferId: string;
  createdAt: Timestamp;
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

export type RecurrenceFrequency = "none" | "daily" | "weekly" | "monthly" | "quarterly" | "yearly";

export interface Expense {
  id: string;
  amount: number; // In user's base currency (INR default)
  category: ExpenseCategory;
  date: Timestamp;
  notes: string;
  walletId?: string;
  walletName?: string;
  currency?: string;
  originalAmount?: number;
  exchangeRate?: number;
  rateTimestamp?: string;
  isRecurring?: boolean;
  recurrenceFrequency?: RecurrenceFrequency;
  merchantName?: string;
  taxAmount?: number;
  paymentMethod?: string;
  attachment?: AttachmentMeta | null;
  subscriptionId?: string;
  billId?: string;
  splitExpenseId?: string;
  periodKey?: string;
  importHash?: string;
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
  walletId?: string;
  walletName?: string;
  currency?: string;
  originalAmount?: number;
  exchangeRate?: number;
  rateTimestamp?: string;
  isRecurring?: boolean;
  recurrenceFrequency?: RecurrenceFrequency;
  attachment?: AttachmentMeta | null;
  importHash?: string;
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
  carryForwardAmount?: number;
  carriedFromMonth?: string;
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
  | "subscription_renewal"
  | "bill_reminder"
  | "emi_reminder"
  | "unusual_spending"
  | "goal_milestone"
  | "challenge_update"
  | "system";

export type NotificationPriority = "low" | "medium" | "high";

export interface AppNotification {
  id: string;
  type: NotificationType;
  priority?: NotificationPriority;
  title: string;
  message: string;
  read: boolean;
  dedupeKey?: string;
  actionUrl?: string;
  createdAt: Timestamp;
}

// ─── Subscription Manager ────────────────────────────────
export type BillingCycle = "monthly" | "quarterly" | "half_yearly" | "yearly";
export type SubscriptionStatus = "active" | "paused" | "archived";

export interface Subscription {
  id: string;
  userId?: string;
  name: string;
  amount: number;
  currency?: string;
  billingCycle: BillingCycle;
  category: ExpenseCategory;
  startDate: Timestamp;
  nextRenewalDate: Timestamp;
  walletId?: string;
  walletName?: string;
  paymentMethod: string;
  notes?: string;
  reminderEnabled: boolean;
  reminderDays?: number[]; // e.g. [7, 3, 0]
  autoConfirm?: boolean;
  status: SubscriptionStatus;
  lastPaidDate?: Timestamp;
  lastPaidPeriodKey?: string;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

// ─── Savings Goals Manager ───────────────────────────────
export type GoalPriority = "low" | "medium" | "high";
export type GoalStatus = "active" | "completed" | "paused";

export interface SavingsGoal {
  id: string;
  userId?: string;
  name: string;
  targetAmount: number;
  currentSavedAmount: number;
  startDate: Timestamp;
  targetDate: Timestamp;
  priority: GoalPriority;
  category: string;
  description?: string;
  imageUrl?: string;
  walletId?: string;
  walletName?: string;
  isEmergencyFund?: boolean;
  status: GoalStatus;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

export interface GoalContribution {
  id: string;
  userId?: string;
  goalId: string;
  goalName?: string;
  amount: number;
  type: "deposit" | "withdrawal" | "reversal";
  date: Timestamp;
  walletId?: string;
  walletName?: string;
  notes?: string;
  isReversed?: boolean;
  reversedContributionId?: string;
  linkedTransferId?: string;
  createdAt: Timestamp;
}

// ─── Bill & EMI Reminder System ──────────────────────────
export type BillFrequency = "one_time" | "monthly" | "quarterly" | "half_yearly" | "yearly";
export type BillCategory =
  | "rent"
  | "electricity"
  | "water"
  | "internet"
  | "mobile"
  | "credit_card"
  | "loan_emi"
  | "insurance"
  | "other";

export interface EmiPaymentRecord {
  id: string;
  date: Timestamp;
  amount: number;
  principalPortion: number;
  interestPortion: number;
  remainingBalance: number;
  periodKey: string;
  expenseId?: string;
}

export interface BillReminder {
  id: string;
  userId?: string;
  billName: string;
  amount: number;
  dueDate: Timestamp;
  frequency: BillFrequency;
  category: BillCategory;
  expenseCategory?: ExpenseCategory;
  walletId?: string;
  walletName?: string;
  status: "upcoming" | "due_today" | "overdue" | "paid";
  reminderEnabled: boolean;
  reminderDays?: number[];
  notes?: string;
  attachment?: AttachmentMeta | null;
  lastPaidDate?: Timestamp;
  lastPaidPeriodKey?: string;
  // EMI tracking fields
  isEmi?: boolean;
  principalAmount?: number;
  interestRate?: number;
  outstandingBalance?: number;
  totalTenureMonths?: number;
  paidInstallments?: number;
  emiHistory?: EmiPaymentRecord[];
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

// ─── Split Expense Manager ───────────────────────────────
export type SplitMethod = "equal" | "custom" | "percentage" | "shares";

export interface SplitParticipant {
  id: string;
  name: string;
  isSelf?: boolean;
}

export interface SplitGroup {
  id: string;
  userId?: string;
  name: string;
  description?: string;
  participants: SplitParticipant[];
  isArchived?: boolean;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

export interface SplitShare {
  participantId: string;
  participantName: string;
  amount: number;
  percentage?: number;
  shares?: number;
}

export interface SplitExpense {
  id: string;
  userId?: string;
  groupId: string;
  title: string;
  totalAmount: number;
  date: Timestamp;
  category: ExpenseCategory;
  paidByParticipantId: string;
  splitMethod: SplitMethod;
  shares: SplitShare[];
  userShareAmount: number;
  recordedPersonalExpenseId?: string;
  notes?: string;
  createdAt: Timestamp;
}

export interface SplitSettlement {
  id: string;
  userId?: string;
  groupId: string;
  fromParticipantId: string;
  fromName: string;
  toParticipantId: string;
  toName: string;
  amount: number;
  date: Timestamp;
  status: "pending" | "completed";
  settlementKey: string; // deduplication key
  notes?: string;
  createdAt: Timestamp;
}

// ─── Net Worth & Financial Health Snapshots ──────────────
export interface FinancialSnapshot {
  id: string; // YYYY-MM
  userId?: string;
  month: string; // YYYY-MM
  snapshotDate: Timestamp;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
  liquidWalletsBalance: number;
  gullakBalance: number;
  goalsBalance: number;
  portfolioValue: number;
  receivablesValue: number;
  manualAssetsValue: number;
  debtsOutstanding: number;
  creditCardOutstanding: number;
  manualLiabilitiesValue: number;
  healthScore?: number;
  isManualOverride?: boolean;
  notes?: string;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

export interface ManualNetWorthItem {
  id: string;
  userId?: string;
  name: string;
  kind: "asset" | "liability";
  category: string;
  amount: number;
  valuationType: "manual" | "auto";
  notes?: string;
  updatedAt?: Timestamp;
  createdAt: Timestamp;
}

// ─── Challenges & Gamification ───────────────────────────
export interface NoSpendChallenge {
  id: string;
  userId?: string;
  title: string;
  durationDays: number;
  startDate: Timestamp;
  endDate: Timestamp;
  targetCategories: ExpenseCategory[];
  excludedEssentialCategories: ExpenseCategory[];
  dailyBudgetAllowance?: number;
  status: "active" | "completed" | "archived";
  estimatedDailyBaseline?: number;
  completedDays?: string[]; // YYYY-MM-DD in IST
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserAchievement {
  id: string;
  userId?: string;
  badgeKey: string;
  title: string;
  description: string;
  icon: string;
  unlockedAt: Timestamp;
}

// ─── What-If Scenarios ───────────────────────────────────
export interface FinancialScenario {
  id: string;
  userId?: string;
  name: string;
  scenarioType:
    | "monthly_savings"
    | "salary_increase"
    | "new_emi"
    | "large_purchase"
    | "expense_reduction"
    | "emergency_fund";
  inputs: Record<string, number>;
  projectedMonthlySavings: number;
  projected12MonthBalance: number;
  notes?: string;
  createdAt: Timestamp;
}

// ─── AI Assistant Conversations ──────────────────────────
export interface AIConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  cards?: {
    title: string;
    value: string;
    subtitle?: string;
    tone?: "positive" | "negative" | "neutral" | "warning";
  }[];
  chartData?: { name: string; value: number }[];
  createdAt: string;
}

// ─── Transaction (unified view) ──────────────────────────
export interface Transaction {
  id: string;
  type: "expense" | "income";
  amount: number;
  categoryOrSource: string;
  date: Timestamp;
  notes: string;
  walletName?: string;
}

// ─── Navigation ──────────────────────────────────────────
export interface NavItem {
  label: string;
  href: string;
  icon: string;
  group?: string;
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
