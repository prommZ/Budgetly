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
  * **Visual Clearing Progress**: Premium progress charting of `% Cleared` vs `% Outstanding`

### 5. **3D Gullak Vault & Evolving Guardian**
* **Volumetric 3D Clay Pot**: High-fidelity clay pot visualization using radial gradients, depth shading, gold metallic center bands, and slot highlights.
* **Interactive Animations**: 
  - *Deposit*: Multiple gold coins and currency notes swirl in a circular motion directly into the coin slot accompanied by a scale spring bounce and visual sound pop labels ("Clink!", "Chaching!").
  - *Withdrawal*: Shakes the vault, overlays dynamic progress cracks, and drains red coin/cash particles downwards from the base.
* **Teddy Bear Guardian HUD**: Evolving SVG avatar representing financial discipline. Evolving through 5 distinct stages (Drooping/Patched, Casual Tee, Scholar Bowtie, Suit-and-Tie Executive, and Golden Crown Sovereign with shield). Dynamically computes HP health indicators, savings age, mood badges, and speech bubble statements.
* **Smart Vault Contract Lock**: Allows users to lock their savings target until a target date. Emergency bypasses require Firebase authentication credential password verification before unlocking.

### 6. **Offline-First Sync Engine**
* **Local Transaction Queuing**: Offline status monitor using browser network events automatically redirects transactions to a local write-queue if connectivity is lost.
* **Auto-Synchronization**: Runs continuous status checks and replays queued write/edit/delete events to Cloud Firestore automatically on internet recovery.
* **Banner HUD Status Indicator**: Renders dynamic, responsive color-coded slide banners ("Back Online" / "Offline Mode") to alert the user of connectivity state changes.

### 7. **Financial Heatmap Calendar**
* View monthly transactions on a visual grid.
* Color-coded day cells: **Pink** (Expenses), **Green** (Incomes), and **Dark Red** (High Expense Days).
* **Interactive Filters**: Dynamic legend controls that let users filter days by status (*No Data*, *Income Only*, *Expense*, *High Expense*) while dimming and disabling non-matching days.
* Click any day to open a details drawer listing that day's transaction ledger.

### 8. **Interactive Analytics & Trends**
* Custom timeframe selectors (Weekly, Monthly, Yearly) and category explorer.
* Multi-series Recharts graphs plotting outstanding borrow balances, repayments, interest accruals, receivables, and combined cash flows.
* Automated insights panel showing top category spends, peak expense day, average daily spends, and current savings rate.

### 9. **Document Statements & Exports**
* **PDF Statement**: Custom-styled statement layout using `jsPDF`.
* **Excel Sheet**: Multi-sheet workbook separating Summary, Expenses, and Incomes using `SheetJS`.
* Optimized CSS print media formatting for paper/printer layouts.

### 10. **PWA Integration**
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
├── app/                              # Next.js App Router Pages
│   ├── (auth)/                       # Authentication Flow
│   │   ├── layout.tsx                # Auth Route Layout
│   │   ├── login/                    # Login Screen
│   │   ├── register/                 # Account Registration
│   │   └── reset-password/           # Password Reset Request
│   ├── (dashboard)/                  # Authenticated Portal
│   │   ├── layout.tsx                # Dashboard Frame (Sidebar, Header)
│   │   ├── page.tsx                  # Home Dashboard HUD
│   │   ├── analytics/                # Financial Trend Explorer
│   │   ├── budgets/                  # Monthly Limits Config
│   │   ├── calendar/                 # Heatmap Transaction Grid
│   │   ├── debts/                    # Advanced Borrowings & EMIs
│   │   ├── expenses/                 # Outflow Transaction Ledger
│   │   ├── gullak/                   # Interactive Savings Clay Pot
│   │   ├── income/                   # Inflow Transaction Ledger
│   │   ├── lending/                  # Money Receivables Tracker
│   │   ├── notifications/            # App Notification Inbox
│   │   ├── portfolio/                # Investments & Asset Ledger
│   │   └── settings/                 # Security & Preferences
│   ├── profile-setup/                # Onboarding Wizard Page
│   ├── error.tsx                     # Global Next Error Boundary
│   ├── not-found.tsx                 # Custom Premium 404 Screen
│   ├── layout.tsx                    # Core Providers Wrap
│   ├── globals.css                   # Custom Design Tokens & Typography
│   └── manifest.ts                   # PWA Manifest Definitions
├── components/                       # Shared & Dedicated Components
│   ├── shared/                       # Global UI Blocks
│   │   ├── page-header.tsx           # Page Header Section Title & Actions
│   │   ├── empty-state.tsx           # Fallback Empty Lists Indicator
│   │   └── loading-skeleton.tsx      # Ghost Skeletons loader
│   ├── layout/                       # Frame Layout Blocks
│   │   ├── sidebar.tsx               # Desktop Navigation Sidebar
│   │   ├── topbar.tsx                # Top Search & Action Header
│   │   └── mobile-drawer.tsx         # Mobile Slide Navigation Drawer
│   ├── ui/                           # Base UI Primitives (Design System)
│   │   ├── button.tsx, badge.tsx     # Buttons and Badge components
│   │   ├── card.tsx, dialog.tsx      # Cards and Form dialog controls
│   │   ├── select.tsx, popover.tsx   # Premium Select and Popovers
│   │   ├── tabs.tsx, progress.tsx    # Tabs and progress tracker bars
│   │   └── ...                       # Textarea, Input, ScrollArea, Sonner
│   ├── budgets/                      # Budget forms
│   ├── expenses/                     # Expense logging forms
│   ├── income/                       # Income logging forms
│   ├── debts/                        # Borrowing / EMI logging forms
│   ├── lending/                      # Money lent registration forms
│   ├── portfolio/                    # Mutual fund & asset forms
│   ├── network-monitor.tsx           # Live Network Banner component
│   └── pwa-initializer.tsx           # Standalone installation hooks
├── lib/                              # Logic Modules & Core Engines
│   ├── firebase/                     # Firebase Storage & Auth Layer
│   │   ├── config.ts                 # SDK Initializations
│   │   ├── firestore.ts              # Document CRUD Wrappers
│   │   ├── sync-engine.ts            # Network Offline-First sync queue
│   │   └── sync-queue.ts             # IndexedDB Queue controller
│   ├── validators/                   # Zod forms validations schemas
│   ├── constants.ts                  # Category arrays, Icons mapping
│   ├── pwa.ts                        # Service workers registrations
│   ├── utils.ts                      # Multi-currency formats & formulas
│   └── report-generator.ts           # jsPDF & SheetJS data sheets compilers
├── providers/                        # Global State & Style Providers
│   ├── auth-provider.tsx             # Active Firebase Session validation
│   └── theme-provider.tsx            # Light/Dark display context
├── stores/                           # Zustand client store files
│   ├── auth-store.ts                 # Active profile state caching
│   ├── network-store.ts              # Online status indicator state
│   ├── notification-store.ts         # User notifications center state
│   └── ui-store.ts                   # Sidebar & layout toggle state
└── types/                            # Global TypeScript Interfaces
    └── index.ts                      # Interfaces definition index
```

---

## Testing, QA Automation & Production Build Verification

### 1. Unit, Financial Calculation & Build Checks
```bash
npm test                     # Vitest financial calculation, date, and report unit tests
npm run lint                 # ESLint verification
npx tsc --noEmit             # Strict TypeScript check
npx next build --webpack     # Production build check (safe with lazy Firebase init)
```

### 2. Safe Local End-to-End Testing (Firebase Emulators + Java Selenium)
All automated browser tests run strictly against the local Firebase Auth & Firestore Emulators (`budgetly-test` project) using deterministic synthetic QA accounts (`scripts/seed-emulator.mjs`). Production Firebase data is never touched.

```bash
# Run the full build + Firebase Emulator + seed + all 24 Java Selenium suites
npm run test:selenium

# Or run targeted suites via Maven Surefire:
cd tests/selenium-java
mvn test -Dtest=AuthenticationTest
mvn test -Dtest=FinancialCalculationsTest
mvn test -Dtest=ExpensesTest,IncomeTest,BudgetsTest
mvn test -Dtest=ReportDownloadTest
mvn test -Dtest=ResponsiveUITest
mvn surefire-report:report
```

Reports and failure screenshots are written to:
- `tests/selenium-java/test-results/selenium-report.html`
- `tests/selenium-java/target/surefire-reports/`
- `tests/selenium-java/screenshots/`

### 3. GitHub Actions & Vercel Environment Variables
Ensure the following client build variables are configured in **GitHub Repository Secrets** and **Vercel (Development, Preview, Production)**:
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`

