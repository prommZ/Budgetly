/**
 * Deterministic synthetic QA seed script strictly targeting the local Firebase Emulators.
 * Aborts immediately if NEXT_PUBLIC_USE_FIREBASE_EMULATORS !== "true" so production data is never touched.
 */
import { initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  connectFirestoreEmulator,
  doc,
  getFirestore,
  setDoc,
  Timestamp,
} from "firebase/firestore";

if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS !== "true") {
  console.error("ABORT: NEXT_PUBLIC_USE_FIREBASE_EMULATORS must be 'true' to run seed-emulator.mjs.");
  process.exit(1);
}

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "budgetly-test";
const authUrl = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL || "http://127.0.0.1:9099";
const fsHost = process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || "127.0.0.1";
const fsPort = Number(process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT || 8080);

const app = initializeApp({
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "demo-budgetly-key",
  authDomain: "localhost",
  projectId,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:000000000000:web:budgetlytest",
});

const auth = getAuth(app);
connectAuthEmulator(auth, authUrl, { disableWarnings: true });

const db = getFirestore(app);
connectFirestoreEmulator(db, fsHost, fsPort);

function getCurrentISTYearMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .formatToParts(new Date())
    .reduce((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});
  const year = Number(parts.year);
  const monthNumber = Number(parts.month);
  return {
    year,
    monthNumber,
    monthKey: `${parts.year}-${parts.month}`,
    prevMonthKey:
      monthNumber === 1
        ? `${year - 1}-12`
        : `${year}-${String(monthNumber - 1).padStart(2, "0")}`,
  };
}

function istTimestamp(year, month, day, hour = 12) {
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(
    hour
  ).padStart(2, "0")}:00:00+05:30`;
  return Timestamp.fromDate(new Date(iso));
}

async function ensureUser(email, password) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    return cred.user;
  } catch (err) {
    if (err?.code === "auth/email-already-in-use") {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      return cred.user;
    }
    throw err;
  }
}

async function seedPrimaryUser(uid) {
  const { year, monthNumber, monthKey, prevMonthKey } = getCurrentISTYearMonth();
  const prevYear = monthNumber === 1 ? year - 1 : year;
  const prevMonth = monthNumber === 1 ? 12 : monthNumber - 1;
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  const now = Timestamp.now();

  await setDoc(doc(db, "usernames", "qatester1"), { uid });
  await setDoc(doc(db, "users", uid, "profile", "data"), {
    firstName: "Aarav",
    lastName: "QA",
    fullName: "Aarav QA",
    username: "qatester1",
    email: "qa1@budgetly.test",
    mobile: "9876543210",
    age: 29,
    gender: "male",
    interests: ["investing", "budgeting"],
    photoURL: "",
    preferences: {
      currency: "INR",
      timezone: "Asia/Kolkata",
      notificationsEnabled: true,
      monthlySavingsTarget: 40000,
    },
    profileCompleted: true,
    createdAt: now,
    updatedAt: now,
  });

  // Wallets
  await setDoc(doc(db, "users", uid, "wallets", "wallet_hdfc"), {
    name: "HDFC Salary",
    type: "bank",
    currency: "INR",
    startingBalance: 50000,
    currentBalance: 145000,
    isDefault: true,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, "users", uid, "wallets", "wallet_cash"), {
    name: "Cash Wallet",
    type: "cash",
    currency: "INR",
    startingBalance: 5000,
    currentBalance: 4200,
    isDefault: false,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  });

  // Incomes (current month + prev month)
  await setDoc(doc(db, "users", uid, "income", "inc_salary_cur"), {
    amount: 120000,
    currency: "INR",
    originalAmount: 120000,
    conversionRateUsed: 1,
    source: "salary",
    walletId: "wallet_hdfc",
    walletName: "HDFC Salary",
    paymentMethod: "Bank Transfer",
    date: istTimestamp(year, monthNumber, 1, 10),
    notes: "Primary Monthly Salary",
    isRecurring: true,
    recurrenceFrequency: "monthly",
    createdAt: now,
  });
  await setDoc(doc(db, "users", uid, "income", "inc_freelance_cur"), {
    amount: 15000,
    currency: "INR",
    originalAmount: 15000,
    conversionRateUsed: 1,
    source: "freelancing",
    walletId: "wallet_hdfc",
    walletName: "HDFC Salary",
    paymentMethod: "UPI",
    date: istTimestamp(year, monthNumber, 3, 15),
    notes: "UI Consulting Bonus",
    createdAt: now,
  });
  await setDoc(doc(db, "users", uid, "income", "inc_salary_prev"), {
    amount: 110000,
    currency: "INR",
    originalAmount: 110000,
    conversionRateUsed: 1,
    source: "salary",
    walletId: "wallet_hdfc",
    walletName: "HDFC Salary",
    date: istTimestamp(prevYear, prevMonth, 1, 10),
    notes: "Previous Month Salary",
    createdAt: now,
  });

  // Expenses (current month + prev month)
  await setDoc(doc(db, "users", uid, "expenses", "exp_food_cur"), {
    amount: 4500,
    currency: "INR",
    originalAmount: 4500,
    conversionRateUsed: 1,
    category: "food",
    merchantName: "BigBasket",
    walletId: "wallet_hdfc",
    walletName: "HDFC Salary",
    paymentMethod: "UPI",
    date: istTimestamp(year, monthNumber, 2, 13),
    notes: "Weekly Groceries",
    createdAt: now,
  });
  await setDoc(doc(db, "users", uid, "expenses", "exp_rent_cur"), {
    amount: 22000,
    currency: "INR",
    originalAmount: 22000,
    conversionRateUsed: 1,
    category: "rent",
    merchantName: "Landlord",
    walletId: "wallet_hdfc",
    walletName: "HDFC Salary",
    paymentMethod: "NEFT",
    date: istTimestamp(year, monthNumber, 4, 9),
    notes: "Apartment Monthly Rent",
    createdAt: now,
  });
  await setDoc(doc(db, "users", uid, "expenses", "exp_travel_prev"), {
    amount: 3200,
    currency: "INR",
    originalAmount: 3200,
    conversionRateUsed: 1,
    category: "travel",
    merchantName: "Uber",
    walletId: "wallet_cash",
    walletName: "Cash Wallet",
    date: istTimestamp(prevYear, prevMonth, 12, 18),
    notes: "Airport Cab",
    createdAt: now,
  });

  // Budgets (current month + prev month)
  await setDoc(doc(db, "users", uid, "budgets", `${monthKey}_food`), {
    userId: uid,
    category: "food",
    limit: 10000,
    spent: 4500,
    month: monthKey,
    year,
    monthNumber,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, "users", uid, "budgets", `${monthKey}_rent`), {
    userId: uid,
    category: "rent",
    limit: 25000,
    spent: 22000,
    month: monthKey,
    year,
    monthNumber,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, "users", uid, "budgets", `${prevMonthKey}_travel`), {
    userId: uid,
    category: "travel",
    limit: 5000,
    spent: 3200,
    month: prevMonthKey,
    year: prevYear,
    monthNumber: prevMonth,
    createdAt: now,
    updatedAt: now,
  });

  // Subscriptions
  await setDoc(doc(db, "users", uid, "subscriptions", "sub_netflix"), {
    name: "Netflix Ultra HD",
    vendor: "Netflix",
    amount: 649,
    currency: "INR",
    billingCycle: "monthly",
    status: "active",
    category: "entertainment",
    startDate: istTimestamp(prevYear, prevMonth, 10, 10),
    nextRenewalDate: istTimestamp(nextYear, nextMonth, 10, 10),
    autoReminderDaysBefore: 3,
    createdAt: now,
    updatedAt: now,
  });

  // Savings Goals
  await setDoc(doc(db, "users", uid, "savings_goals", "goal_emergency"), {
    name: "Emergency Reserve Fund",
    category: "emergency",
    targetAmount: 300000,
    currentSavedAmount: 120000,
    status: "active",
    walletId: "wallet_hdfc",
    walletName: "HDFC Salary",
    startDate: istTimestamp(prevYear, prevMonth, 1, 10),
    targetDate: istTimestamp(year + 1, monthNumber, 1, 10),
    autoContributionAmount: 10000,
    createdAt: now,
    updatedAt: now,
  });

  // Bills / EMIs
  await setDoc(doc(db, "users", uid, "bills", "bill_fiber"), {
    billName: "ACT Fibernet Broadband",
    amount: 1179,
    category: "internet",
    dueDate: istTimestamp(year, monthNumber, 25, 10),
    frequency: "monthly",
    status: "upcoming",
    isEmi: false,
    autoCreateExpense: true,
    createdAt: now,
    updatedAt: now,
  });

  // Debts & Lends
  await setDoc(doc(db, "users", uid, "debts", "debt_laptop"), {
    debtName: "MacBook Pro EMI",
    personName: "HDFC Credit Card",
    debtType: "credit_card",
    amount: 60000,
    interestRate: 12,
    interestType: "simple",
    repaymentFrequency: "monthly",
    date: istTimestamp(prevYear, prevMonth, 1, 10),
    dueDate: istTimestamp(nextYear + 1, nextMonth, 1, 10),
    notes: "No cost equivalent",
    status: "pending",
    repayments: [],
    createdAt: now,
  });
  await setDoc(doc(db, "users", uid, "lends", "lend_rohan"), {
    lendName: "Rohan Travel Advance",
    personName: "Rohan",
    amount: 8000,
    interestRate: 0,
    interestType: "none",
    repaymentFrequency: "monthly",
    date: istTimestamp(year, monthNumber, 1, 10),
    returnDate: istTimestamp(nextYear, nextMonth, 15, 10),
    notes: "Goa flights share",
    status: "pending",
    repayments: [],
    createdAt: now,
  });

  // Portfolio
  await setDoc(doc(db, "users", uid, "assets", "asset_nifty50"), {
    assetName: "Nifty 50 Index Direct",
    category: "mutual_fund",
    investmentAmount: 100000,
    currentValue: 118500,
    riskLevel: "medium",
    purchaseDate: istTimestamp(prevYear, prevMonth, 5, 10),
    notes: "Long term SIP",
    createdAt: now,
  });

  // Gullak
  await setDoc(doc(db, "users", uid, "gullak_config", "goal"), {
    goalAmount: 50000,
    currentSavings: 12500,
    targetDuration: 365,
    goalStartDate: istTimestamp(year, monthNumber, 1, 10),
  });
  await setDoc(doc(db, "users", uid, "gullak_transactions", "gullak_tx_1"), {
    amount: 12500,
    type: "deposit",
    date: istTimestamp(year, monthNumber, 2, 11),
    notes: "Initial Gullak Deposit",
  });

  // Split Group + Expense
  await setDoc(doc(db, "users", uid, "split_groups", "grp_flat402"), {
    name: "Flat 402 Utilities",
    description: "Shared apartment bills",
    participants: [
      { id: "self", name: "Aarav QA", isSelf: true },
      { id: "p_rahul", name: "Rahul", isSelf: false },
    ],
    createdAt: now,
  });
  await setDoc(doc(db, "users", uid, "split_expenses", "sexp_wifi"), {
    userId: uid,
    groupId: "grp_flat402",
    title: "Electricity Bill",
    totalAmount: 2400,
    category: "utilities",
    paidByParticipantId: "self",
    splitMethod: "equal",
    shares: [
      { participantId: "self", participantName: "Aarav QA", amount: 1200 },
      { participantId: "p_rahul", participantName: "Rahul", amount: 1200 },
    ],
    userShareAmount: 1200,
    date: istTimestamp(year, monthNumber, 3, 16),
    createdAt: now,
  });

  // Notification
  await setDoc(doc(db, "users", uid, "notifications", "notif_welcome"), {
    title: "Monthly Cycle Ready",
    message: `Your ${monthKey} budget cycle is active with 2 allocated budgets.`,
    type: "budget_alert",
    priority: "medium",
    read: false,
    createdAt: now,
  });
}

async function seedSecondaryUser(uid) {
  const now = Timestamp.now();
  await setDoc(doc(db, "usernames", "qatester2"), { uid });
  await setDoc(doc(db, "users", uid, "profile", "data"), {
    firstName: "Priya",
    lastName: "Isolation",
    fullName: "Priya Isolation",
    username: "qatester2",
    email: "qa2@budgetly.test",
    mobile: "9123456789",
    age: 27,
    gender: "female",
    interests: ["savings"],
    photoURL: "",
    preferences: { currency: "INR", timezone: "Asia/Kolkata" },
    profileCompleted: true,
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, "users", uid, "expenses", "exp_user2_secret"), {
    amount: 99999,
    category: "shopping",
    merchantName: "User2PrivateStore",
    date: now,
    notes: "STRICT_ISOLATION_SECRET_NOTE",
    createdAt: now,
  });
}

async function main() {
  const user1 = await ensureUser("qa1@budgetly.test", "Password123!");
  await seedPrimaryUser(user1.uid);
  console.log(`Seeded QA User 1 (qa1@budgetly.test, uid=${user1.uid})`);

  const user2 = await ensureUser("qa2@budgetly.test", "Password123!");
  await seedSecondaryUser(user2.uid);
  console.log(`Seeded QA User 2 (qa2@budgetly.test, uid=${user2.uid})`);

  process.exit(0);
}

main().catch((err) => {
  console.error("Failed to seed Firebase Emulators:", err);
  process.exit(1);
});
