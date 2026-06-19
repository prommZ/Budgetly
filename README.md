# 💰 Budgetly V2

Budgetly is a premium, minimal, and lightning-fast **Personal Finance Operating System** designed for individuals who want total control over their financial health. 

Inspired by the clean aesthetics of Notion, Stripe, and Apple design languages, Budgetly delivers a professional-grade dashboard with real-time syncing, visual analytics, interactive heatmap calendars, and multi-format report exports.

---

## ✨ Features

### 1. **Premium Dashboard Overview**
* Custom time-based greeting messages.
* Dynamic counter metric cards (Income, Expenses, Savings, Pending Debts, and Budget limits).
* Unified recent transactions logs sorted in real-time.
* Budget progress bars with threshold alerts (Safe, Warning, Critical, and Exceeded).
* Quick action shortcuts to register transactions.

### 2. **Transaction CRUD Modules**
* **Expenses**: Categorize and log spends with custom notes, dates, and amounts. Real-time search, category filtering, and sorting.
* **Income**: Track earnings by source (Salary, Freelancing, Business, etc.) with matching color-coded filters.

### 3. **Smart Budget Planner**
* Allocate monthly spending limits per expense category.
* **Sync Tool**: Recalculates category spending limits with logged expenses on demand.
* Trigger alerts when spending hits 80%, 90%, or 100% of limits.

### 4. **Debts & Lending Operating System**
* **Lending**: Manage money lent to contacts. Tracks return dates, status badges, and automatically logs an income when a lend is marked as "received".
* **Advanced Debt / Loan Management**:
  * **Amortization & Interest Formulas**: Computes precise simple vs compound interest configurations based on custom loan duration terms.
  * **Payment Frequency Estimator**: Calculates exact EMI plans over custom payment cycles (Daily, Weekly, Monthly, Quarterly, Yearly).
  * **Payment History Ledger**: Tracks repayment transactions, automatically distributing portions into interest paid off first, then principal.
  * **Expense Syncing**: Automatically posts recorded repayments directly to the `expenses` transaction ledger to sync balances.
  * **Visual Clearing Progress**: Premium progress charting of `% Cleared` vs `% Outstanding`.

### 5. **Financial Heatmap Calendar**
* View monthly transactions on a visual grid.
* Color-coded day cells: **Pink** (Expenses), **Green** (Incomes), and **Dark Red** (High Expense Days).
* **Interactive Filters**: Dynamic legend controls that let users filter days by status (*No Data*, *Income Only*, *Expense*, *High Expense*) while dimming and disabling non-matching days.
* Click any day to open a details drawer listing that day's transaction ledger.

### 6. **Interactive Analytics**
* Five distinct Recharts visual widgets (PieChart distribution, Trend Area graph, Column charts, etc.).
* Automated insights panel showing top category spends, peak expense day, average daily spends, and current savings rate.

### 7. **Document Statements & Exports**
* **PDF Statement**: Custom-styled statement layout using `jsPDF`.
* **Excel Sheet**: Multi-sheet workbook separating Summary, Expenses, and Incomes using `SheetJS`.
* Optimized CSS print media formatting for paper/printer layouts.

### 8. **PWA Integration**
* Fully installable standalone app.
* Manifest setup featuring custom theme configuration (`#ff5b8a`) and maskable icons.
* Service Worker cache-first strategies for fast offline loads of static assets.

---

## 🛠️ Tech Stack

* **Frontend**: Next.js 16 (App Router), React 19, TypeScript
* **Styling**: Tailwind CSS v4, Framer Motion (page and dialog transitions), Lucide Icons
* **UI Primitives**: `@base-ui/react` (Popover, Dropdown menu, Select, Dialog)
* **Forms**: React Hook Form, Zod validators
* **Charts**: Recharts
* **Database & File Store**: Firebase Firestore (real-time listeners), Firebase Storage
* **Authentication**: Firebase Authentication (Email/Password)
* **State Management**: Zustand
* **Document compilation**: jsPDF, SheetJS (xlsx)

---

## 🚀 Getting Started & Running the App

### Step 1: Install Dependencies
Install all required node packages:
```bash
npm install
```

### Step 2: Configure Environment Variables
Create a `.env.local` file in the root directory and copy the template:
```bash
cp .env.local.example .env.local
```
Fill in your Firebase credentials in `.env.local`:
```env
NEXT_PUBLIC_FIREBASE_API_KEY=your_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_project_id.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id
```

### Step 3: Run the Development Server
Start the local Next dev server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view the application in your browser.

### Step 4: Run Linter & Builds
Verify type check success and code style compliance:
```bash
npm run lint    # Audits ESLint (0 errors)
npm run build   # Compiles production-ready bundle
```

---

## 📂 Directory Structure Reference

```
src/
├── app/                          # Next.js App Router Pages
│   ├── (auth)/                   # Authentication Pages
│   ├── (dashboard)/              # Protected Core App Views
│   ├── profile-setup/            # Onboarding/Profile setup
│   ├── error.tsx                 # Global Error Boundary
│   ├── not-found.tsx             # Custom 404 Page
│   └── globals.css               # Tailored CSS Design Tokens
├── components/
│   ├── ui/                       # Accessible Base-UI wrappers
│   ├── layout/                   # Sidebar, Topbar, Mobile Drawer
│   ├── budgets/                  # Budget modal forms & cards
│   ├── expenses/                 # Expense modal forms & filters
│   ├── income/                   # Income modal forms & lists
│   └── calendar/                 # Heatmap Calendar grids
├── lib/
│   ├── firebase/                 # Firebase configuration, storage, & auth APIs
│   ├── validators/               # Zod validation schemas
│   ├── utils.ts                  # Currency & date formatting helpers
│   └── report-generator.ts       # jsPDF & SheetJS compiler functions
├── stores/                       # Zustand UI, Auth, and Notification state
└── types/                        # Global Type definitions
```
