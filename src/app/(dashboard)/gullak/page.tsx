"use client";

import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { onSnapshotListener, addDocument, updateDocument, deleteDocument, addAuditLog } from "@/lib/firebase/firestore";
import { formatCurrency, cn } from "@/lib/utils";
import { toSafeDate, toSafeMillis, formatSafeDate, compareDatesAsc, compareDatesDesc } from "@/lib/date-utils";
import { PageHeader } from "@/components/shared/page-header";
import { ModuleExportButtons } from "@/components/shared/module-export-buttons";
import { buildGullakModuleExport } from "@/lib/report-generator";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { ListSkeleton } from "@/components/shared/loading-skeleton";
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/config";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  ArrowDownRight,
  ArrowUpRight,
  Lock,
  Unlock,
  History,
  Calendar as CalendarIcon,
  Loader2,
  ShieldAlert,
  MoreVertical,
  Edit2,
  Trash2,
  Eye,
  Heart,
  CalendarDays,
  AlertOctagon,
  Search,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { format, isAfter, isBefore } from "date-fns";
import { toast } from "sonner";
import { Timestamp } from "firebase/firestore";
import { audioSynth } from "@/lib/audio-synthesizer";

interface GullakState {
  id?: string;
  goalAmount: number;
  currentSavings: number;
  lockedUntil?: Timestamp | null;
  targetDuration?: number;
  targetDelay?: number;
  goalStartDate?: Timestamp | null;
}

interface GullakTransaction {
  id: string;
  amount: number;
  type: "deposit" | "withdrawal";
  date: Timestamp;
  notes: string;
  runningBalance?: number;
  isDeleted?: boolean;
  linkedLedgerId?: string;
}

// ─── Teddy Bear SVG Component ───────────────────────────────────
function TeddySVG({ stage, health, locked }: { stage: number; health: number; locked: boolean }) {
  const isSad = health < 25;
  const isWorried = health >= 25 && health < 50;
  const isInvincible = health >= 90;

  // Fur colors based on stage
  let furColor = "#c49a6c"; // base brown
  let innerEarColor = "#deab72";
  const snoutColor = "#e5c199";

  if (stage === 1) {
    furColor = "#ab8b65"; // dull / tired fur
    innerEarColor = "#c9aa83";
  } else if (stage === 6) {
    furColor = "#d97706"; // glowing golden fur
    innerEarColor = "#fbbf24";
  }

  return (
    <svg width="120" height="130" viewBox="0 0 100 110" className="drop-shadow-md select-none transition-all duration-500">
      {/* Platform */}
      <ellipse cx="50" cy="100" rx="38" ry="6" fill="#3f2b18" opacity="0.25" />

      {/* Cape (Stage 6 only) */}
      {stage === 6 && (
        <path d="M 30,78 Q 15,95 24,105 Q 50,110 76,105 Q 85,95 70,78 Z" fill="#dc2626" stroke="#991b1b" strokeWidth="1" />
      )}

      {/* Feet & Hands */}
      <circle cx="28" cy="92" r="10" fill={furColor} />
      <circle cx="28" cy="92" r="6" fill={snoutColor} />
      <circle cx="72" cy="92" r="10" fill={furColor} />
      <circle cx="72" cy="92" r="6" fill={snoutColor} />

      <circle cx="22" cy="74" r="8" fill={furColor} />
      
      {stage === 6 ? (
        <g>
          <circle cx="78" cy="74" r="8" fill={furColor} />
          {/* Golden Shield */}
          <path d="M 74,68 L 84,68 L 86,76 Q 79,84 72,76 Z" fill="#fbbf24" stroke="#d97706" strokeWidth="1.5" />
          <polygon points="79,71 81,75 77,75" fill="#ffffff" />
        </g>
      ) : (
        <circle cx="78" cy="74" r="8" fill={furColor} />
      )}

      {/* Protective Steel key/shield if locked */}
      {locked && (
        <g transform="translate(16, 68) rotate(-15)">
          {/* Key handle */}
          <circle cx="5" cy="5" r="4" fill="none" stroke="#94a3b8" strokeWidth="1.8" />
          {/* Key shaft */}
          <line x1="5" y1="9" x2="5" y2="18" stroke="#94a3b8" strokeWidth="2.2" />
          {/* Key teeth */}
          <line x1="5" y1="13" x2="8" y2="13" stroke="#94a3b8" strokeWidth="1.5" />
          <line x1="5" y1="16" x2="8" y2="16" stroke="#94a3b8" strokeWidth="1.5" />
        </g>
      )}

      {/* Body */}
      <circle cx="50" cy="78" r="21" fill={furColor} />
      
      {/* Outfits based on Stage */}
      {stage === 1 && (
        <g>
          <rect x="44" y="74" width="8" height="8" fill="#a16207" opacity="0.4" rx="1" />
          <line x1="42" y1="78" x2="54" y2="78" stroke="#451a03" strokeWidth="1.2" />
          <line x1="48" y1="72" x2="48" y2="84" stroke="#451a03" strokeWidth="1.2" />
        </g>
      )}

      {stage === 2 && (
        <path d="M 32,72 Q 50,84 68,72 Q 68,88 50,96 Q 32,88 32,72 Z" fill="#10b981" />
      )}

      {stage === 3 && (
        <g>
          <path d="M 32,72 Q 50,84 68,72 Q 68,88 50,96 Q 32,88 32,72 Z" fill="#3b82f6" />
          <polygon points="40,70 50,82 60,70 50,73" fill="#2563eb" />
          <polygon points="44,72 56,80 56,72 44,80" fill="#ef4444" />
          <circle cx="50" cy="76" r="2" fill="#b91c1c" />
        </g>
      )}

      {stage === 4 && (
        <g>
          <path d="M 32,72 Q 50,84 68,72 Q 68,88 50,96 Q 32,88 32,72 Z" fill="#374151" />
          <polygon points="44,70 50,83 56,70" fill="#ffffff" />
          <polygon points="49,76 51,76 52,86 50,89 48,86" fill="#8b5cf6" />
          <polygon points="32,72 41,80 37,86" fill="#1f2937" />
          <polygon points="68,72 59,80 63,86" fill="#1f2937" />
        </g>
      )}

      {stage === 5 && (
        <g>
          {/* Royal Dark Blue Suit */}
          <path d="M 32,72 Q 50,84 68,72 Q 68,88 50,96 Q 32,88 32,72 Z" fill="#1e3a8a" />
          {/* White Shirt Collar */}
          <polygon points="44,70 50,83 56,70" fill="#ffffff" />
          {/* Gold Tie */}
          <polygon points="49,76 51,76 52,87 50,90 48,87" fill="#fbbf24" />
          {/* Lapeled coat */}
          <polygon points="32,72 41,80 36,87" fill="#172554" />
          <polygon points="68,72 59,80 64,87" fill="#172554" />
        </g>
      )}

      {stage === 6 && (
        <g>
          {/* Sovereign Purple Luxury Outfit */}
          <path d="M 32,72 Q 50,84 68,72 Q 68,88 50,96 Q 32,88 32,72 Z" fill="#6b21a8" />
          <path d="M 40,70 L 50,85 L 60,70 Z" fill="#fbbf24" opacity="0.3" />
        </g>
      )}

      {/* Ears */}
      <circle cx="28" cy="36" r="11" fill={furColor} />
      <circle cx="28" cy="36" r="6.5" fill={innerEarColor} />
      <circle cx="72" cy="36" r="11" fill={furColor} />
      <circle cx="72" cy="36" r="6.5" fill={innerEarColor} />

      {/* Head */}
      <circle cx="50" cy="56" r="26" fill={furColor} />

      {/* Eyes */}
      <circle cx="41" cy="51" r="3" fill="#1c1c1c" />
      <circle cx="59" cy="51" r="3" fill="#1c1c1c" />

      {/* Eyebrows based on locked state and moods */}
      {locked ? (
        <g>
          <path d="M 35,46 L 45,49" stroke="#1c1c1c" strokeWidth="2" strokeLinecap="round" />
          <path d="M 65,46 L 55,49" stroke="#1c1c1c" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : isSad ? (
        <g>
          <path d="M 36,44 Q 41,47 45,45" fill="none" stroke="#1c1c1c" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M 64,44 Q 59,47 55,45" fill="none" stroke="#1c1c1c" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      ) : isWorried && !isSad ? (
        <g>
          <path d="M 37,45 Q 41,43 45,46" fill="none" stroke="#1c1c1c" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M 63,45 Q 59,43 55,46" fill="none" stroke="#1c1c1c" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      ) : isInvincible ? (
        <g>
          <path d="M 36,44 Q 41,42 46,45" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
          <path d="M 64,44 Q 59,42 54,45" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <path d="M 36,44 Q 41,43 46,44" fill="none" stroke="#1c1c1c" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M 64,44 Q 59,43 54,44" fill="none" stroke="#1c1c1c" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      )}

      {/* Snout */}
      <ellipse cx="50" cy="63" rx="9.5" ry="6.5" fill={snoutColor} />
      <polygon points="47,60 53,60 50,64" fill="#1c1c1c" />

      {/* Mouth */}
      {locked ? (
        <line x1="45" y1="67" x2="55" y2="67" stroke="#1c1c1c" strokeWidth="1.8" strokeLinecap="round" />
      ) : isSad ? (
        <path d="M 46,68 Q 50,65 54,68" fill="none" stroke="#1c1c1c" strokeWidth="1.2" strokeLinecap="round" />
      ) : isWorried ? (
        <line x1="46" y1="66" x2="54" y2="66" stroke="#1c1c1c" strokeWidth="1.2" strokeLinecap="round" />
      ) : (
        <path d="M 46,65 Q 50,69 54,65" fill="none" stroke="#1c1c1c" strokeWidth="1.2" strokeLinecap="round" />
      )}

      {/* Crown (Stage 6 only) */}
      {stage === 6 && (
        <g>
          <polygon points="38,33 42,21 50,27 58,21 62,33" fill="#fbbf24" stroke="#d97706" strokeWidth="1.2" />
          <circle cx="42" cy="20" r="1.5" fill="#ef4444" />
          <circle cx="50" cy="26" r="1.5" fill="#3b82f6" />
          <circle cx="58" cy="20" r="1.5" fill="#ef4444" />
        </g>
      )}
    </svg>
  );
}

function GullakContent() {
  const { user, profile } = useAuthStore();
  const searchParams = useSearchParams();
  const action = searchParams.get("action");

  // Core Gullak States
  const [gullak, setGullak] = useState<GullakState>({
    goalAmount: 10000,
    currentSavings: 0,
    lockedUntil: null,
    targetDuration: 12,
    targetDelay: 0,
    goalStartDate: null,
  });
  const [transactions, setTransactions] = useState<GullakTransaction[]>([]);

  // Dialog & Form States
  const [actionType, setActionType] = useState<"deposit" | "withdrawal" | null>(
    action === "deposit" ? "deposit" : action === "withdraw" ? "withdrawal" : null
  );
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Safety Double-Verification workflows
  const [confirmStep, setConfirmStep] = useState<"input" | "warning">("input");
  const [consentChecked, setConsentChecked] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [now] = useState(() => Date.now());

  // Edit Transaction States
  const [editOpen, setEditOpen] = useState(false);
  const [editTx, setEditTx] = useState<GullakTransaction | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editDate, setEditDate] = useState<Date>(new Date());

  // Delete Transaction States
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTx, setDeleteTx] = useState<GullakTransaction | null>(null);

  // Details View States
  const [txDetailsOpen, setTxDetailsOpen] = useState(false);
  const [detailTx, setDetailTx] = useState<any>(null);

  // Goal Setting States
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalVal, setGoalVal] = useState("");
  const [durationVal, setDurationVal] = useState("12");
  const [delayVal, setDelayVal] = useState("0");
  const [lockDate, setLockDate] = useState<Date | null>(null);

  // Animation Trigger States
  const [animateCrack, setAnimateCrack] = useState(false);
  const [showGlow, setShowGlow] = useState(false);
  const [flyingParticles, setFlyingParticles] = useState<{
    id: number;
    type: "coin" | "note";
    startX: number;
    startY: number;
    delay: number;
  }[]>([]);

  // Ledger Search, Filter & Sort States
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<"all" | "deposit" | "withdrawal" | "deleted">("all");
  const [ledgerSort, setLedgerSort] = useState<"date-desc" | "date-asc" | "amount-desc" | "amount-asc">("date-desc");
  const [drainingParticles, setDrainingParticles] = useState<{
    id: number;
    type: "coin" | "note";
    startX: number;
    startY: number;
    delay: number;
  }[]>([]);
  const [soundPopups, setSoundPopups] = useState<{
    id: number;
    text: string;
    x: number;
    y: number;
    colorClass?: string;
  }[]>([]);
  const [isBouncing, setIsBouncing] = useState(false);

  // Load Gullak data from Firestore
  useEffect(() => {
    if (!user) return;

    const unsubConfig = onSnapshotListener(
      user.uid,
      "gullak_config",
      (docs) => {
        if (docs && docs.length > 0) {
          const docData = docs[0] as any;
          setGullak({
            ...docData,
            targetDuration: docData.targetDuration ?? 12,
            targetDelay: docData.targetDelay ?? 0,
            goalStartDate: docData.goalStartDate ?? Timestamp.now(),
          });
        } else {
          // Initialize default document
          addDocument(user.uid, "gullak_config", {
            goalAmount: 10000,
            currentSavings: 0,
            lockedUntil: null,
            targetDuration: 12,
            targetDelay: 0,
            goalStartDate: Timestamp.now(),
          });
        }
      }
    );

    const unsubTx = onSnapshotListener(
      user.uid,
      "gullak_transactions",
      (docs) => {
        setTransactions(
          (docs as GullakTransaction[]).sort(
            (a, b) => compareDatesDesc(a.date, b.date)
          )
        );
      }
    );

    return () => {
      unsubConfig();
      unsubTx();
    };
  }, [user]);

  // Keep gullak_config.currentSavings in sync with transactions (Source of Truth)
  useEffect(() => {
    if (!user) return;
    const configId = (gullak as any).id;
    if (!configId) return;

    const computedSavings = transactions
      .filter((tx) => !tx.isDeleted)
      .reduce((sum, tx) => {
        return tx.type === "deposit" ? sum + tx.amount : sum - tx.amount;
      }, 0);

    if (gullak.currentSavings !== computedSavings) {
      updateDocument(user.uid, "gullak_config", configId, {
        currentSavings: computedSavings,
      }).catch((err) => console.error("Auto-heal savings balance failed:", err));
    }
  }, [user, transactions, gullak]);

  const handleAction = (type: "deposit" | "withdrawal") => {
    setActionType(type);
    setAmount("");
    setNotes("");
    setConfirmStep("input");
    setConsentChecked(false);
    setConfirmPassword("");
  };

  const handleSaveGoal = async () => {
    if (!user) return;
    const gVal = Number(goalVal);
    const durVal = Number(durationVal);
    const delVal = Number(delayVal);
    if (!gVal || gVal <= 0) {
      toast.error("Please enter a valid goal amount");
      return;
    }
    if (durVal < 1) {
      toast.error("Target duration must be at least 1 month");
      return;
    }

    if (isLockedCurrently) {
      const currentLockDate = toSafeDate(gullak.lockedUntil);
      if (!lockDate || (currentLockDate && isBefore(lockDate, currentLockDate))) {
        toast.error("Cannot shorten or remove an active savings lock. You can only extend it!");
        return;
      }
    }

    try {
      const configId = (gullak as any).id;
      if (configId) {
        await updateDocument(user.uid, "gullak_config", configId, {
          goalAmount: gVal,
          targetDuration: durVal,
          targetDelay: delVal,
          lockedUntil: lockDate ? Timestamp.fromDate(lockDate) : null,
          goalStartDate: gullak.goalStartDate || Timestamp.now(),
        });
      }
      toast.success("Savings Goal and Timeline updated!");
      setGoalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to update goal");
    }
  };

  // Intermediate trigger before execution to prompt safety warn workflow
  const triggerTransactionVerify = () => {
    const val = Number(amount);
    if (!val || val <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }

    if (actionType === "withdrawal") {
      if (val > gullak.currentSavings) {
        toast.error("Insufficient balance in Gullak");
        return;
      }
      // Enter warning consent step
      setConfirmStep("warning");
    } else {
      // Deposit proceeds directly
      executeTransaction();
    }
  };

  const executeTransaction = async () => {
    if (!user) return;
    const val = Number(amount);
    const configId = (gullak as any).id;
    if (!configId) return;

    const currentLockDate = toSafeDate(gullak.lockedUntil);
    const isLockedCurrently = !!(currentLockDate && isAfter(currentLockDate, new Date()));

    // Safe Double verification path for locked emergency withdrawals
    if (actionType === "withdrawal" && isLockedCurrently) {
      if (!confirmPassword) {
        toast.error("Password re-verification is required.");
        return;
      }
      setSubmitting(true);
      try {
        const currentUser = getFirebaseAuth().currentUser;
        if (!currentUser || !currentUser.email) {
          toast.error("Active auth session not found.");
          setSubmitting(false);
          return;
        }
        // Secure validation checks using Firebase Auth re-authentication credentials
        const credential = EmailAuthProvider.credential(currentUser.email, confirmPassword);
        await reauthenticateWithCredential(currentUser, credential);
      } catch (err) {
        console.error("Double verification password match failed:", err);
        toast.error("Verification failed: Incorrect password.");
        setSubmitting(false);
        return;
      }
    }

    setSubmitting(true);
    try {
      let linkedLedgerId = "";
      if (actionType === "deposit") {
        linkedLedgerId = await addDocument(user.uid, "expenses", {
          amount: val,
          category: "other",
          date: Timestamp.now(),
          notes: `Gullak Deposit: ${notes || "Dropped savings into Gullak"}`,
        });
      } else {
        linkedLedgerId = await addDocument(user.uid, "income", {
          amount: val,
          source: "other",
          date: Timestamp.now(),
          notes: `Gullak Withdrawal: ${notes || "Emergency Gullak withdrawal"}`,
        });
      }

      const txData = {
        amount: val,
        type: actionType,
        date: Timestamp.now(),
        notes: notes || (actionType === "deposit" ? "Gullak deposit" : "Gullak withdrawal"),
        linkedLedgerId,
      };
      const txId = await addDocument(user.uid, "gullak_transactions", txData);

      await addAuditLog(
        user.uid,
        "CREATE",
        "gullak_transactions",
        txId,
        null,
        txData
      );

      const newSavings =
        actionType === "deposit"
          ? gullak.currentSavings + val
          : gullak.currentSavings - val;

      await updateDocument(user.uid, "gullak_config", configId, {
        currentSavings: Math.max(0, newSavings),
      });

      // TRIGGER POLISHED ANIMATIONS AFTER SAVING TO FIRESTORE
      if (actionType === "deposit") {
        const isBigCelebration = val >= 10000;
        const count = isBigCelebration ? 30 : Math.min(16, Math.max(5, Math.floor(val / 150) + 3));
        
        const newParticles = Array.from({ length: count }).map((_, idx) => {
          const isNote = val >= 500 && idx % 3 === 0;
          let startX = 0;
          let startY = 0;
          let delay = 0;

          if (isBigCelebration) {
            // Spiral inward trajectory coordinates
            const angle = (idx / 30) * Math.PI * 8;
            const distance = 220 - idx * 5;
            startX = Math.cos(angle) * distance;
            startY = Math.sin(angle) * distance - 100;
            delay = idx * 0.05;
          } else {
            // Orbiting sweep curves
            const angle = Math.random() * Math.PI * 2;
            const distance = 150 + Math.random() * 60;
            startX = Math.cos(angle) * distance;
            startY = -180 - Math.random() * 100;
            delay = idx * 0.12;
          }

          return {
            id: Date.now() + idx,
            type: isNote ? ("note" as const) : ("coin" as const),
            startX,
            startY,
            delay,
          };
        });

        setFlyingParticles(newParticles);
        setShowGlow(true);
        
        const animDuration = (count * (isBigCelebration ? 0.05 : 0.12) + 1.8) * 1000;
        setTimeout(() => {
          setFlyingParticles([]);
          setShowGlow(false);
        }, animDuration);

        newParticles.forEach((p) => {
          setTimeout(() => {
            setIsBouncing(true);
            setTimeout(() => setIsBouncing(false), 500);

            // Play synthesized sounds
            if (p.type === "coin") {
              audioSynth.playCoinDrop();
            } else {
              audioSynth.playChaching();
            }

            const sounds = isBigCelebration ? ["JACKPOT!", "Chaching!", "Rich!", "+₹", "Success!"] : ["Clink!", "Chaching!", "Drop!", "+₹", "Plink!"];
            const soundText = sounds[Math.floor(Math.random() * sounds.length)];
            const textToShow = soundText === "+₹" ? `+₹${Math.round(val / count)}` : soundText;
            const sId = Math.random() + Date.now();
            setSoundPopups((prev) => [
              ...prev,
              {
                id: sId,
                text: textToShow,
                x: (Math.random() - 0.5) * 60,
                y: -40 - Math.random() * 20,
                colorClass: isBigCelebration 
                  ? "text-yellow-400 font-black text-xs shadow-lg drop-shadow animate-bounce-fade"
                  : "text-emerald-400 font-extrabold shadow-sm drop-shadow",
              },
            ]);
            setTimeout(() => {
              setSoundPopups((prev) => prev.filter((s) => s.id !== sId));
            }, 1000);
          }, (p.delay + 1.0) * 1000);
        });

        toast.success(isBigCelebration ? "💰 Spectacular! Landmark savings logged!" : "Money dropped into Gullak!");
      } else {
        // Withdrawal animation: shake pot first, then spawn leaking particles
        setAnimateCrack(true);
        const shakeDuration = val > 1000 ? 1500 : 800;
        setTimeout(() => setAnimateCrack(false), shakeDuration);

        const count = Math.min(15, Math.max(4, Math.floor(val / 200) + 3));
        const newDrains = Array.from({ length: count }).map((_, idx) => {
          const isNote = val >= 500 && idx % 3 === 0;
          const startX = (Math.random() - 0.5) * 50;
          const startY = 30 + Math.random() * 15;
          const delay = idx * 0.1;
          return {
            id: Date.now() + idx,
            type: isNote ? ("note" as const) : ("coin" as const),
            startX,
            startY,
            delay,
          };
        });
        setDrainingParticles(newDrains);
        setTimeout(() => setDrainingParticles([]), (count * 0.1 + 1.5) * 1000);

        newDrains.forEach((p) => {
          setTimeout(() => {
            const warningPopups = ["Crack!", "Leak!", "Break!", "-₹", "Whoosh!"];
            const text = warningPopups[Math.floor(Math.random() * warningPopups.length)];
            const textToShow = text === "-₹" ? `-₹${Math.round(val / count)}` : text;
            const sId = Math.random() + Date.now();
            setSoundPopups((prev) => [
              ...prev,
              {
                id: sId,
                text: textToShow,
                x: p.startX + (Math.random() - 0.5) * 20,
                y: p.startY + 60,
                colorClass: "text-red-400 font-extrabold shadow-sm drop-shadow",
              },
            ]);
            setTimeout(() => {
              setSoundPopups((prev) => prev.filter((s) => s.id !== sId));
            }, 1000);
          }, (p.delay + 0.5) * 1000);
        });

        toast.success("Money withdrawn from Gullak!");
        // Add warning notification system
        await addDocument(user.uid, "notifications", {
          type: "system",
          title: isLockedCurrently ? "🚨 Emergency Gullak Unlock!" : "⚠️ Gullak Withdrawal Done",
          message: `Withdrew ${formatCurrency(val)} from savings. ${
            isLockedCurrently
              ? "Emergency lock bypass was authorized by re-verification."
              : "Savings progress has declined."
          }`,
          read: false,
          createdAt: Timestamp.now(),
        });
      }

      setActionType(null);
    } catch (err) {
      console.error(err);
      toast.error("Transaction failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (tx: GullakTransaction) => {
    setEditTx(tx);
    setEditAmount(tx.amount.toString());
    setEditNotes(tx.notes);
    setEditDate(toSafeDate(tx.date) || new Date());
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!user || !editTx) return;
    const newAmount = Number(editAmount);
    if (!newAmount || newAmount <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }

    setSubmitting(true);
    try {
      const configId = (gullak as any).id;
      if (!configId) return;

      const oldAmount = editTx.amount;
      const type = editTx.type;

      await addAuditLog(
        user.uid,
        "UPDATE",
        "gullak_transactions",
        editTx.id,
        { amount: oldAmount, notes: editTx.notes, date: editTx.date },
        { amount: newAmount, notes: editNotes, date: Timestamp.fromDate(editDate) }
      );

      await updateDocument(user.uid, "gullak_transactions", editTx.id, {
        amount: newAmount,
        notes: editNotes,
        date: Timestamp.fromDate(editDate),
      });

      const diff = newAmount - oldAmount;
      const newSavings = type === "deposit"
        ? gullak.currentSavings + diff
        : gullak.currentSavings - diff;

      await updateDocument(user.uid, "gullak_config", configId, {
        currentSavings: Math.max(0, newSavings),
      });

      const linkedId = (editTx as any).linkedLedgerId;
      if (linkedId) {
        if (type === "deposit") {
          await updateDocument(user.uid, "expenses", linkedId, {
            amount: newAmount,
            notes: `Gullak Deposit: ${editNotes || "Dropped savings into Gullak"}`,
            date: Timestamp.fromDate(editDate),
          });
        } else {
          await updateDocument(user.uid, "income", linkedId, {
            amount: newAmount,
            notes: `Gullak Withdrawal: ${editNotes || "Emergency Gullak withdrawal"}`,
            date: Timestamp.fromDate(editDate),
          });
        }
      }

      toast.success("Transaction updated successfully!");
      setEditOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to update transaction");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDelete = (tx: GullakTransaction) => {
    setDeleteTx(tx);
    setDeleteOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!user || !deleteTx) return;

    setSubmitting(true);
    try {
      const configId = (gullak as any).id;
      if (!configId) return;

      await addAuditLog(
        user.uid,
        "DELETE",
        "gullak_transactions",
        deleteTx.id,
        { amount: deleteTx.amount, notes: deleteTx.notes, date: deleteTx.date, type: deleteTx.type },
        null
      );

      // Soft-delete transaction by marking isDeleted as true
      await updateDocument(user.uid, "gullak_transactions", deleteTx.id, {
        isDeleted: true,
      });

      const newSavings = deleteTx.type === "deposit"
        ? gullak.currentSavings - deleteTx.amount
        : gullak.currentSavings + deleteTx.amount;

      await updateDocument(user.uid, "gullak_config", configId, {
        currentSavings: Math.max(0, newSavings),
      });

      const linkedId = (deleteTx as any).linkedLedgerId;
      if (linkedId) {
        if (deleteTx.type === "deposit") {
          await deleteDocument(user.uid, "expenses", linkedId);
        } else {
          await deleteDocument(user.uid, "income", linkedId);
        }
      }

      toast.success("Transaction deleted successfully!");
      setDeleteOpen(false);
    } catch (err) {
      console.error(err);
      toast.error("Failed to delete transaction");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestoreTransaction = async (tx: GullakTransaction) => {
    if (!user) return;
    setSubmitting(true);
    try {
      const configId = (gullak as any).id;
      if (!configId) return;

      // 1. Create a linked document in expenses or income
      let linkedLedgerId = "";
      if (tx.type === "deposit") {
        // Re-create expense record
        linkedLedgerId = await addDocument(user.uid, "expenses", {
          amount: tx.amount,
          category: "savings",
          date: tx.date,
          notes: tx.notes || "Gullak Savings Deposit (Restored)",
        });
      } else {
        // Re-create income record
        linkedLedgerId = await addDocument(user.uid, "income", {
          amount: tx.amount,
          source: "savings_withdrawal",
          date: tx.date,
          notes: tx.notes || "Gullak Savings Withdrawal (Restored)",
        });
      }

      // 2. Mark Gullak transaction as active (isDeleted = false) and bind new linked ID
      await updateDocument(user.uid, "gullak_transactions", tx.id, {
        isDeleted: false,
        linkedLedgerId: linkedLedgerId || null,
      });

      // 3. Recalculate and update the currentSavings
      const newSavings = tx.type === "deposit"
        ? gullak.currentSavings + tx.amount
        : gullak.currentSavings - tx.amount;

      await updateDocument(user.uid, "gullak_config", configId, {
        currentSavings: Math.max(0, newSavings),
      });

      // 4. Log audit log
      await addAuditLog(
        user.uid,
        "CREATE",
        "gullak_transactions",
        tx.id,
        null,
        { ...tx, isDeleted: false, linkedLedgerId }
      );

      toast.success("Transaction restored successfully!");
    } catch (err) {
      console.error("Failed to restore transaction:", err);
      toast.error("Failed to restore transaction");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDetails = (tx: GullakTransaction, runningBalance: number) => {
    setDetailTx({ ...tx, runningBalance });
    setTxDetailsOpen(true);
  };

  // Core Calculations & Teddy State Parameters Generator
  const progressPercent = gullak.goalAmount > 0 ? Math.min(100, Math.round((gullak.currentSavings / gullak.goalAmount) * 100)) : 0;
  const remainingGoal = Math.max(0, gullak.goalAmount - gullak.currentSavings);
  const lockedUntilDate = toSafeDate(gullak.lockedUntil);
  const isLockedCurrently = !!(lockedUntilDate && isAfter(lockedUntilDate, new Date()));

  // Goal Timeline Calculations
  const startDay = toSafeDate(gullak.goalStartDate) ?? new Date(now - 5 * 24 * 60 * 60 * 1000);
  const totalMonths = (gullak.targetDuration ?? 12) + (gullak.targetDelay ?? 0);
  const expectedCompletion = new Date(startDay);
  expectedCompletion.setMonth(expectedCompletion.getMonth() + totalMonths);

  const remainingDays = Math.max(0, Math.ceil((expectedCompletion.getTime() - now) / (24 * 60 * 60 * 1000)));
  let remainingTimeText = "Completed!";
  if (remainingDays > 0) {
    const remMonths = Math.floor(remainingDays / 30);
    const remDays = remainingDays % 30;
    if (remMonths > 0) {
      remainingTimeText = `${remMonths} Months, ${remDays} Days`;
    } else {
      remainingTimeText = `${remDays} Days`;
    }
  }

  // Real-time Modal Timeline Calculations
  const modalStartDay = toSafeDate(gullak.goalStartDate) ?? new Date();
  const modalTotalMonths = (Number(durationVal) || 12) + (Number(delayVal) || 0);
  const modalExpectedCompletion = new Date(modalStartDay);
  modalExpectedCompletion.setMonth(modalExpectedCompletion.getMonth() + modalTotalMonths);

  const modalRemainingDays = Math.max(0, Math.ceil((modalExpectedCompletion.getTime() - now) / (24 * 60 * 60 * 1000)));
  let modalRemainingTimeText = "Completed!";
  if (modalRemainingDays > 0) {
    const remMonths = Math.floor(modalRemainingDays / 30);
    const remDays = modalRemainingDays % 30;
    if (remMonths > 0) {
      modalRemainingTimeText = `${remMonths} Months, ${remDays} Days`;
    } else {
      modalRemainingTimeText = `${remDays} Days`;
    }
  }

  const numDeposits = transactions.filter((t) => t.type === "deposit" && !t.isDeleted).length;
  const numWithdrawals = transactions.filter((t) => t.type === "withdrawal" && !t.isDeleted).length;

  const nowMillis = now;
  const sevenDaysAgo = nowMillis - 7 * 24 * 60 * 60 * 1000;
  const recentWithdrawalsCount = transactions.filter((t) => {
    const ms = toSafeMillis(t.date);
    return t.type === "withdrawal" && !t.isDeleted && ms !== null && ms >= sevenDaysAgo;
  }).length;

  const largeWithdrawalPenalty = transactions.some((t) => {
    const ms = toSafeMillis(t.date);
    return (
      t.type === "withdrawal" &&
      !t.isDeleted &&
      ms !== null &&
      ms >= sevenDaysAgo &&
      (t.amount > 5000 || (gullak.goalAmount > 0 && t.amount >= gullak.goalAmount * 0.2))
    );
  });

  // HP = Base 50 + Savings progress bonus + locked security bonus - recent withdrawal stress penalty - large withdrawal penalty
  let teddyHealth = 50 + Math.round(progressPercent / 2);
  if (isLockedCurrently) teddyHealth += 10;
  teddyHealth -= recentWithdrawalsCount * 15;
  if (largeWithdrawalPenalty) teddyHealth -= 20;
  teddyHealth = Math.max(0, Math.min(100, teddyHealth));

  // Age = Base 1.0 + time elapsed saving progress ratio + deposit growth - withdrawal stress
  const totalGoalDays = (gullak.targetDuration ?? 12) * 30;
  const daysSaving = Math.max(0, Math.ceil((now - startDay.getTime()) / (24 * 60 * 60 * 1000)));
  const timeRatio = totalGoalDays > 0 ? (daysSaving / totalGoalDays) : 0;
  let teddyAge = 1.0 + timeRatio * 4.0 + numDeposits * 0.1 - numWithdrawals * 0.25;
  teddyAge = Math.max(1.0, Math.round(teddyAge * 10) / 10);

  // Happiness = HP * 0.8 + (deposits * 2) - (withdrawals * 8)
  const teddyHappiness = Math.max(0, Math.min(100, Math.round(teddyHealth * 0.8 + (numDeposits * 2) - (numWithdrawals * 8))));

  // Evolution Stage (6 Stages)
  let baseStage = 1;
  if (progressPercent >= 100) {
    baseStage = 6;
  } else if (progressPercent >= 85) {
    baseStage = 5;
  } else if (progressPercent >= 60) {
    baseStage = 4;
  } else if (progressPercent >= 35) {
    baseStage = 3;
  } else if (progressPercent >= 15) {
    baseStage = 2;
  }

  let finalStage = baseStage;
  if (recentWithdrawalsCount >= 2 || numWithdrawals > 4) {
    finalStage = Math.max(1, finalStage - 1);
  }
  if (isLockedCurrently) {
    finalStage = Math.min(6, finalStage + 1);
  }

  const teddyStage = finalStage;
  const stageNames = [
    "",
    "Poor Teddy",
    "Healthy Teddy",
    "Student Teddy",
    "Professional Teddy",
    "Business Teddy",
    "Luxury Teddy"
  ];
  const teddyStageName = stageNames[teddyStage];

  // Wealth level tags mapping
  const wealthLevels = [
    "",
    "Penniless",
    "Budgeter",
    "Saver",
    "Investor",
    "Financially Free",
    "Ultra-Wealthy"
  ];
  const teddyWealthLevel = wealthLevels[teddyStage];

  let teddyMood = "Content";
  let moodColor = "text-sky-400 bg-sky-400/10 border-sky-400/20";
  if (isLockedCurrently) {
    teddyMood = "Serious Protector";
    moodColor = "text-amber-500 bg-amber-500/10 border-amber-500/20 font-semibold";
  } else if (teddyHealth < 25) {
    teddyMood = "Critically Stressed";
    moodColor = "text-red-400 bg-red-400/10 border-red-400/20 animate-pulse border-red-500/35";
  } else if (teddyHealth < 50) {
    teddyMood = "Anxious / Worried";
    moodColor = "text-amber-400 bg-amber-400/10 border-amber-400/20";
  } else if (teddyHealth < 75) {
    teddyMood = "Content";
    moodColor = "text-sky-400 bg-sky-400/10 border-sky-400/20";
  } else if (teddyHealth < 90) {
    teddyMood = "Happy & Safe";
    moodColor = "text-emerald-400 bg-emerald-400/10 border-emerald-400/20";
  } else {
    teddyMood = "Invincible Guardian";
    moodColor = "text-violet-400 bg-violet-400/10 border-violet-400/25 font-bold border-violet-400/30";
  }

  // Dynamic speech dialog for Teddy
  let teddyQuote = "Your savings are safe.";
  if (teddyHealth < 25) {
    teddyQuote = "Oh no... my health is critically low! Please feed the Gullak, no more withdrawals! 😭";
  } else if (teddyHealth < 50) {
    teddyQuote = "I'm feeling a bit anxious. The recent withdrawals are draining my energy. Let's start saving again! 😟";
  } else if (isLockedCurrently && teddyHealth >= 90) {
    teddyQuote = "With these locked vaults, I feel invincible! Your fortune is perfectly guarded. 🛡️👑";
  } else if (isLockedCurrently) {
    teddyQuote = "VAULT SECURED: I am keeping strict watch over your locks! No unauthorized breaks! 🛡️🐻";
  } else if (progressPercent >= 100) {
    teddyQuote = "UNBELIEVABLE! You have reached your ultimate goal! I am so proud of your dedication! 🎉🐻🏆";
  } else if (progressPercent >= 80) {
    teddyQuote = "Wow, we are extremely close! The finish line is right there, keep going! 🚀✨";
  } else if (progressPercent >= 50) {
    teddyQuote = "Fantastic! We've saved half of our goal! Look how smart I dress now! 💼👔";
  } else if (numDeposits > 5 && recentWithdrawalsCount === 0) {
    teddyQuote = "You're building a solid habit! My age and strength grow daily with your deposits. 🍏";
  } else {
    teddyQuote = "Welcome to Gullak! Drop some coins to feed me and watch me grow! 🪙";
  }

  // Chronological running balance calculation (only on active non-deleted transactions)
  const activeTxs = transactions.filter((t) => !t.isDeleted);
  const sortedOldToNew = [...activeTxs].sort((a, b) => compareDatesAsc(a.date, b.date));
  const computedTxs = sortedOldToNew.reduce<{
    list: (GullakTransaction & { runningBalance: number })[];
    savings: number;
  }>((acc, tx) => {
    const nextSavings = tx.type === "deposit" ? acc.savings + tx.amount : acc.savings - tx.amount;
    return {
      list: [...acc.list, { ...tx, runningBalance: nextSavings }],
      savings: nextSavings,
    };
  }, { list: [], savings: 0 }).list;

  // Filter list by selected tab/type
  let filteredList: any[] = [];
  if (ledgerTypeFilter === "deleted") {
    filteredList = transactions.filter((t) => t.isDeleted);
  } else {
    filteredList = computedTxs;
    if (ledgerTypeFilter !== "all") {
      filteredList = filteredList.filter((t) => t.type === ledgerTypeFilter);
    }
  }

  // Search filter
  if (ledgerSearch.trim() !== "") {
    const q = ledgerSearch.toLowerCase();
    filteredList = filteredList.filter((t) => t.notes?.toLowerCase().includes(q));
  }

  // Sorting
  const displayTransactions = [...filteredList].sort((a, b) => {
    if (ledgerSort === "date-desc") {
      return compareDatesDesc(a.date, b.date);
    } else if (ledgerSort === "date-asc") {
      return compareDatesAsc(a.date, b.date);
    } else if (ledgerSort === "amount-desc") {
      return b.amount - a.amount;
    } else if (ledgerSort === "amount-asc") {
      return a.amount - b.amount;
    }
    return 0;
  });

  // Timeline schedule indicators calculations
  const targetDate = new Date(startDay);
  targetDate.setMonth(targetDate.getMonth() + (gullak.targetDuration ?? 12));

  // Required savings calculations
  const reqMonthly = remainingDays > 0 ? Math.round((remainingGoal / (remainingDays / 30)) * 100) / 100 : 0;
  const reqWeekly = remainingDays > 0 ? Math.round((remainingGoal / (remainingDays / 7)) * 100) / 100 : 0;
  const reqDaily = remainingDays > 0 ? Math.round((remainingGoal / remainingDays) * 100) / 100 : 0;

  // Estimated completion date based on average savings speed
  const daysElapsed = Math.max(1, Math.ceil((now - startDay.getTime()) / (24 * 60 * 60 * 1000)));
  const dailySavingSpeed = gullak.currentSavings / daysElapsed;
  let estimatedCompletion: Date | null = null;
  if (dailySavingSpeed > 0 && remainingGoal > 0) {
    const daysToFinish = Math.ceil(remainingGoal / dailySavingSpeed);
    estimatedCompletion = new Date(now + daysToFinish * 24 * 60 * 60 * 1000);
  } else if (remainingGoal === 0) {
    estimatedCompletion = startDay;
  }

  // Delay status
  const expectedDailyRate = gullak.goalAmount / (totalGoalDays || 1);
  const currentExpectedSavings = expectedDailyRate * daysSaving;
  const isBehind = gullak.currentSavings < currentExpectedSavings;
  const delayDays = isBehind ? Math.ceil((currentExpectedSavings - gullak.currentSavings) / (expectedDailyRate || 1)) : 0;
  let delayStatus = "On Track";
  if (gullak.targetDelay && gullak.targetDelay > 0) {
    delayStatus = `Extended by ${gullak.targetDelay} Months`;
  } else if (delayDays > 0 && remainingGoal > 0) {
    delayStatus = `Behind schedule by ${delayDays} days`;
  } else if (remainingGoal === 0) {
    delayStatus = "Goal Achieved!";
  }

  return (
    <>
      <style>{`
        @keyframes swirl-in {
          0% {
            transform: translate(var(--startX), var(--startY)) rotate(0deg) scale(0.4);
            opacity: 0;
          }
          15% {
            opacity: 1;
            transform: translate(calc(var(--startX) * 0.8), calc(var(--startY) * 0.8)) rotate(180deg) scale(1.1);
          }
          50% {
            transform: translate(calc(var(--startX) * 0.4), calc(var(--startY) * 0.4)) rotate(360deg) scale(1);
          }
          85% {
            transform: translate(calc(var(--startX) * 0.1), -15px) rotate(540deg) scale(0.9);
            opacity: 1;
          }
          100% {
            transform: translate(0px, 0px) rotate(720deg) scale(0.1);
            opacity: 0;
          }
        }
        @keyframes leak-down {
          0% {
            transform: translate(var(--startX), var(--startY)) scale(1) rotate(0deg);
            opacity: 0;
          }
          15% {
            opacity: 1;
            transform: translate(var(--startX), calc(var(--startY) + 10px)) scale(1.1) rotate(15deg);
          }
          100% {
            transform: translate(calc(var(--startX) * 1.6), calc(var(--startY) + 140px)) scale(0.4) rotate(180deg);
            opacity: 0;
          }
        }
        @keyframes bounce-fade {
          0% { transform: translateY(0) scale(0.6); opacity: 0; }
          30% { transform: translateY(-15px) scale(1.1); opacity: 1; }
          100% { transform: translateY(-30px) scale(0.8); opacity: 0; }
        }
        @keyframes spring-bounce {
          0% { transform: scale(1); }
          30% { transform: scale(1.12, 0.88) translateY(-5px); }
          50% { transform: scale(0.9, 1.08) translateY(-12px); }
          70% { transform: scale(1.05, 0.95) translateY(2px); }
          85% { transform: scale(0.98, 1.02) translateY(-1px); }
          100% { transform: scale(1) translateY(0); }
        }
        @keyframes premium-crack-shake {
          0%, 100% { transform: translate(0, 0) rotate(0deg); }
          10%, 90% { transform: translate(-6px, 4px) rotate(-1.5deg); }
          20%, 80% { transform: translate(6px, -4px) rotate(1.5deg); }
          30%, 70% { transform: translate(-4px, 2px) rotate(-1deg); }
          45%, 55% { transform: translate(4px, -2px) rotate(1deg); }
        }
        @keyframes breathing-pot {
          0%, 100% { transform: scale(1) translateY(0); }
          50% { transform: scale(1.025) translateY(-2px); }
        }
        @keyframes shadow-breath {
          0%, 100% { transform: scale(1); opacity: 0.4; }
          50% { transform: scale(1.05); opacity: 0.28; }
        }
        .animate-swirl-in {
          animation: swirl-in 1.1s cubic-bezier(0.25, 1, 0.5, 1) forwards;
        }
        .animate-leak-down {
          animation: leak-down 1.2s cubic-bezier(0.25, 1, 0.5, 1) forwards;
        }
        .animate-bounce-fade {
          animation: bounce-fade 0.8s ease-out forwards;
        }
        .animate-spring-bounce {
          animation: spring-bounce 0.6s cubic-bezier(0.25, 1, 0.5, 1);
        }
        .animate-pot-heavy-shake {
          animation: premium-crack-shake 0.6s ease-in-out infinite;
        }
        .animate-pot-breath {
          animation: breathing-pot 4s ease-in-out infinite;
        }
        .animate-shadow-breath {
          animation: shadow-breath 4s ease-in-out infinite;
        }
      `}</style>

      <PageHeader
        title="Savings Gullak"
        description="A traditional Indian-style digital clay pot savings tracker. Lock assets, set limits, and earn warnings."
        action={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <ModuleExportButtons
              testIdPrefix="gullak"
              buildTable={() =>
                buildGullakModuleExport(
                  profile?.fullName || user?.email || "Budgetly User",
                  transactions as any,
                  gullak.currentSavings,
                  gullak.goalAmount
                )
              }
            />
            <Button onClick={() => {
              setGoalVal(gullak.goalAmount.toString());
              setDurationVal((gullak.targetDuration ?? 12).toString());
              setDelayVal((gullak.targetDelay ?? 0).toString());
              setLockDate(toSafeDate(gullak.lockedUntil));
              setGoalOpen(true);
            }} variant="outline" data-testid="gullak-setup-btn" className="rounded-xl border-border bg-card shadow-sm flex-1 sm:flex-initial">
              Setup Goal & Lock
            </Button>
          </div>
        }
      />

      <div className="space-y-6 select-none">
        {/* Core Dashboard Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Main Visual Arena Card */}
          <Card className="glass-card border-border md:col-span-2 relative flex flex-col items-center justify-center p-6 min-h-[420px]">
            {/* Lock Status overlay indicators */}
            <div className="absolute top-4 left-4 flex gap-2">
              {isLockedCurrently ? (
                <Badge className="bg-red-500/10 text-red-400 border border-red-500/20 text-[9px] font-bold flex items-center gap-1">
                  <Lock className="h-3 w-3" /> LOCKED UNTIL {formatSafeDate(gullak.lockedUntil, "MMM dd, yyyy")}
                </Badge>
              ) : (
                <Badge className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[9px] font-bold flex items-center gap-1">
                  <Unlock className="h-3 w-3" /> UNLOCKED
                </Badge>
              )}
            </div>

            {/* Upgraded Flying Money & Coins Particle Overlay */}
            <div className="absolute top-[48%] left-[50%] w-0 h-0 pointer-events-none z-30">
              {flyingParticles.map((p) => (
                <div
                  key={p.id}
                  className="absolute animate-swirl-in"
                  style={{
                    "--startX": `${p.startX}px`,
                    "--startY": `${p.startY}px`,
                    animationDelay: `${p.delay}s`,
                  } as React.CSSProperties}
                >
                  {p.type === "coin" ? (
                    <svg width="24" height="24" viewBox="0 0 100 100" className="drop-shadow-md">
                      <circle cx="50" cy="50" r="44" fill="url(#goldGrad)" stroke="#b45309" strokeWidth="5" />
                      <circle cx="50" cy="50" r="26" fill="none" stroke="#d97706" strokeWidth="3" strokeDasharray="5,4" />
                      <text x="50" y="64" fontSize="38" fontWeight="bold" fill="#78350f" textAnchor="middle">₹</text>
                    </svg>
                  ) : (
                    <div className="bg-emerald-500 border border-emerald-600 rounded px-2 py-0.5 text-white text-[10px] font-bold shadow-md whitespace-nowrap flex items-center gap-0.5">
                      💵 ₹
                    </div>
                  )}
                </div>
              ))}

              {drainingParticles.map((p) => (
                <div
                  key={p.id}
                  className="absolute animate-leak-down"
                  style={{
                    "--startX": `${p.startX}px`,
                    "--startY": `${p.startY}px`,
                    animationDelay: `${p.delay}s`,
                  } as React.CSSProperties}
                >
                  {p.type === "coin" ? (
                    <svg width="18" height="18" viewBox="0 0 100 100" className="drop-shadow-sm">
                      <circle cx="50" cy="50" r="44" fill="#f87171" stroke="#b91c1c" strokeWidth="6" />
                      <text x="50" y="64" fontSize="38" fontWeight="bold" fill="#7f1d1d" textAnchor="middle">₹</text>
                    </svg>
                  ) : (
                    <div className="bg-red-500 border border-red-600 rounded px-1.5 py-0.5 text-white text-[9px] font-bold shadow-sm whitespace-nowrap flex items-center gap-0.5">
                      💸 -₹
                    </div>
                  )}
                </div>
              ))}

              {soundPopups.map((s) => (
                <div
                  key={s.id}
                  className={`absolute text-[10px] font-extrabold select-none pointer-events-none animate-bounce-fade ${s.colorClass}`}
                  style={{
                    left: `${s.x}px`,
                    top: `${s.y}px`,
                  }}
                >
                  {s.text}
                </div>
              ))}
            </div>

            {/* Clay pot graphic SVG upgraded with premium 3D elements */}
            <div className={`relative transition-all duration-300 ${animateCrack ? "animate-pot-heavy-shake" : isBouncing ? "animate-spring-bounce" : "hover:scale-[1.01]"}`}>
              <svg width="280" height="280" viewBox="0 0 100 100" className={showGlow ? "drop-shadow-[0_0_35px_rgba(251,191,36,0.85)] filter transition-all duration-300" : "drop-shadow-2xl transition-all duration-300"}>
                <defs>
                  <radialGradient id="clayGrad3D" cx="35%" cy="35%" r="65%">
                    <stop offset="0%" stopColor="#ffab73" />
                    <stop offset="25%" stopColor="#e08d53" />
                    <stop offset="65%" stopColor="#cd853f" />
                    <stop offset="85%" stopColor="#a0522d" />
                    <stop offset="95%" stopColor="#7a3a18" />
                    <stop offset="100%" stopColor="#4c1e05" />
                  </radialGradient>
                  <linearGradient id="neckGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#7a3a18" />
                    <stop offset="50%" stopColor="#cd853f" />
                    <stop offset="100%" stopColor="#4c1e05" />
                  </linearGradient>
                  <linearGradient id="rimGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#4c1e05" />
                    <stop offset="50%" stopColor="#cd853f" />
                    <stop offset="100%" stopColor="#3c1603" />
                  </linearGradient>
                  <linearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#d97706" />
                    <stop offset="30%" stopColor="#fbbf24" />
                    <stop offset="70%" stopColor="#fef08a" />
                    <stop offset="100%" stopColor="#b45309" />
                  </linearGradient>
                  <linearGradient id="slotGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#1a0a03" />
                    <stop offset="100%" stopColor="#050201" />
                  </linearGradient>
                </defs>
                
                {/* Base platform shadow */}
                <ellipse cx="50" cy="91" rx="32" ry="5.5" fill="#000000" opacity="0.4" filter="blur(1.5px)" className="animate-shadow-breath" style={{ transformOrigin: '50px 91px' }} />

                <g className={animateCrack ? "" : isBouncing ? "" : "animate-pot-breath"} style={{ transformOrigin: '50px 59px' }}>
                  {/* Pot Neck */}
                  <path d="M 42,26 L 39,18 L 61,18 L 58,26 Z" fill="url(#neckGrad)" stroke="#4c1e05" strokeWidth="0.8" />
                  {/* Neck details */}
                  <path d="M 43,26 L 45,31 L 55,31 L 57,26 Z" fill="url(#clayGrad3D)" stroke="#4c1e05" strokeWidth="0.5" />

                  {/* Mouth Rim */}
                  <ellipse cx="50" cy="18" rx="11" ry="3" fill="url(#rimGrad)" stroke="#4c1e05" strokeWidth="1" />
                  <ellipse cx="50" cy="18" rx="8" ry="1.8" fill="#3c1603" />

                  {/* Main Pot Body */}
                  <circle cx="50" cy="59" r="32.5" fill="url(#clayGrad3D)" stroke="#4c1e05" strokeWidth="1" />

                  {/* Ornamental Gold band around the belly */}
                  <path d="M 17.8,60 Q 50,68 82.2,60 L 81.3,64 Q 50,72 18.7,64 Z" fill="url(#goldGrad)" stroke="#92400e" strokeWidth="0.4" />
                  
                  {/* Gold dots details */}
                  <circle cx="28" cy="62.5" r="1.2" fill="#ffffff" opacity="0.95" />
                  <circle cx="39" cy="64.5" r="1.5" fill="#ffffff" opacity="0.95" />
                  <circle cx="50" cy="65.5" r="1.8" fill="#ffffff" opacity="0.95" />
                  <circle cx="61" cy="64.5" r="1.5" fill="#ffffff" opacity="0.95" />
                  <circle cx="72" cy="62.5" r="1.2" fill="#ffffff" opacity="0.95" />

                  {/* Upper decorative belt (etched look) */}
                  <path d="M 23,43 Q 50,49 77,43" fill="none" stroke="#ffe3a8" strokeWidth="1" strokeDasharray="3,3" opacity="0.75" />

                  {/* 3D Specular reflection */}
                  <path d="M 23,45 A 27.5,27.5 0 0,1 45,28.5 A 32.5,32.5 0 0,0 23,45 Z" fill="#ffffff" opacity="0.22" />
                  <ellipse cx="64" cy="48" rx="6" ry="3" fill="#ffffff" opacity="0.1" transform="rotate(15 64 48)" />

                  {/* Coin Slot */}
                  <rect x="42" y="44" width="16" height="3" rx="0.8" fill="url(#slotGrad)" stroke="#331405" strokeWidth="0.6" />
                  
                  {/* Jagged crack animation overlay on withdraw */}
                  {animateCrack && (
                    <path
                      d={Number(amount) > 1000 ? "M 50,45 L 47,51 L 53,56 L 48,64 L 54,72 M 48,64 L 42,70 L 45,78" : "M 50,45 L 48,50 L 53,55 L 49,62 L 52,70"}
                      fill="none"
                      stroke="#f87171"
                      strokeWidth={Number(amount) > 1000 ? "2.6" : "1.6"}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="drop-shadow-[0_0_4px_#ef4444]"
                    />
                  )}
                </g>
              </svg>
            </div>

            {/* Quick action triggers buttons */}
            <div className="flex gap-4 mt-8 z-10 w-full max-w-[320px]">
              <Button
                onClick={() => handleAction("deposit")}
                className="flex-1 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-xs font-semibold py-2.5 text-white shadow-md transition-all hover:-translate-y-0.5 active:translate-y-0"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Drop Coin
              </Button>
              <Button
                onClick={() => handleAction("withdrawal")}
                variant="outline"
                className="flex-1 rounded-xl border-border text-xs font-semibold py-2.5 bg-card hover:bg-accent text-destructive hover:text-destructive shadow-sm transition-all hover:-translate-y-0.5 active:translate-y-0"
              >
                <ArrowDownRight className="mr-1.5 h-3.5 w-3.5" /> Withdraw
              </Button>
            </div>
          </Card>

          {/* Teddy Guardian Alert & Statistics Panel */}
          <div className="space-y-6">
            {/* Teddy Guardian Box speaking quotes */}
            <Card className="glass-card border-border p-5 flex flex-col items-center text-center justify-center relative min-h-[220px]">
              <TeddySVG stage={teddyStage} health={teddyHealth} locked={isLockedCurrently} />

              {/* Speech balloon */}
              <div className="mt-4 bg-primary/10 border border-primary/20 text-[11px] text-foreground font-semibold px-4 py-2.5 rounded-2xl relative max-w-[240px] leading-relaxed shadow-sm">
                &quot;{teddyQuote}&quot;
                <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 bg-primary/10 border-t border-l border-primary/20 rotate-45" style={{ backgroundColor: "#271b2d" }} />
              </div>
            </Card>

            {/* Teddy Bear Guardian Status HUD Card */}
            <Card className="glass-card border-border p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Guardian HUD</span>
                <Badge className={`text-[9px] px-1.5 py-0.5 border ${moodColor} select-none`}>
                  {teddyMood}
                </Badge>
              </div>

              <div className="space-y-3">
                {/* Health & Happiness HUD */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <div className="flex justify-between items-center text-[10px] font-medium text-foreground">
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Heart className="h-3.5 w-3.5 text-red-500 fill-red-500/20" /> Health
                      </span>
                      <span className="font-bold">{teddyHealth}%</span>
                    </div>
                    <Progress
                      value={teddyHealth}
                      className="h-1.5 bg-background/50"
                      indicatorClassName={`transition-all duration-500 ${
                        teddyHealth < 25
                          ? "bg-red-500"
                          : teddyHealth < 50
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                      }`}
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between items-center text-[10px] font-medium text-foreground">
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Sparkles className="h-3.5 w-3.5 text-yellow-500" /> Happiness
                      </span>
                      <span className="font-bold">{teddyHappiness}%</span>
                    </div>
                    <Progress
                      value={teddyHappiness}
                      className="h-1.5 bg-background/50"
                      indicatorClassName={`transition-all duration-500 ${
                        teddyHappiness < 25
                          ? "bg-red-500"
                          : teddyHappiness < 50
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                      }`}
                    />
                  </div>
                </div>

                {/* 2x2 Stats Grid */}
                <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-border/50 text-[10px]">
                  <div>
                    <span className="text-muted-foreground block">Evolution Stage</span>
                    <span className="font-bold text-foreground block truncate mt-0.5" title={teddyStageName}>
                      {teddyStageName}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Wealth Level</span>
                    <Badge variant="outline" className="text-[8px] font-extrabold text-primary border-primary/20 bg-primary/5 mt-0.5">
                      {teddyWealthLevel}
                    </Badge>
                  </div>
                  <div>
                    <span className="text-muted-foreground flex items-center gap-1">
                      <CalendarDays className="h-3 w-3 text-muted-foreground" /> Age
                    </span>
                    <span className="font-bold text-foreground block mt-0.5">
                      {teddyAge} Years
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Activity</span>
                    <span className="font-bold text-foreground block mt-0.5">
                      {numDeposits} Dep / {numWithdrawals} Wd
                    </span>
                  </div>
                </div>
              </div>
            </Card>

            {/* Financial summary goals cards */}
            <Card className="glass-card border-border p-4 space-y-4">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Gullak Balance</span>
                <div className="text-xl font-bold text-foreground">{formatCurrency(gullak.currentSavings)}</div>
                <div className="flex items-center justify-between text-[10px] text-muted-foreground mt-1">
                  <span>Goal: {formatCurrency(gullak.goalAmount)}</span>
                  <span>{progressPercent}% Complete</span>
                </div>
              </div>

              <Progress value={progressPercent} className="h-2 bg-background/50" indicatorClassName="bg-primary" />

              <div className="flex justify-between items-center text-xs pt-1 border-t border-border/50">
                <span className="text-muted-foreground">Remaining to Goal:</span>
                <span className="font-bold text-foreground">{formatCurrency(remainingGoal)}</span>
              </div>
            </Card>

            {/* Goal Timeline & Schedule HUD Card */}
            <Card className="glass-card border-border p-4 space-y-3">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Goal Timeline & Schedule</span>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Target Amount:</span>
                  <span className="font-bold text-foreground">{formatCurrency(gullak.goalAmount)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Target Date:</span>
                  <span className="font-bold text-foreground">{format(targetDate, "MMM dd, yyyy")}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Time Remaining:</span>
                  <span className="font-bold text-foreground">{remainingTimeText}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Est. Completion:</span>
                  <span className="font-bold text-emerald-500">
                    {estimatedCompletion ? format(estimatedCompletion, "MMM dd, yyyy") : "N/A"}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Delay Status:</span>
                  <span className={cn("font-bold", isBehind ? "text-amber-500" : "text-emerald-500")}>
                    {delayStatus}
                  </span>
                </div>

                <div className="border-t border-border/50 pt-2 space-y-1.5">
                  <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Required Savings (to hit target)</span>
                  <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
                    <div className="bg-background/40 p-1.5 rounded-lg border border-border/50">
                      <span className="text-muted-foreground block text-[8px]">Daily</span>
                      <span className="font-bold text-foreground">{formatCurrency(reqDaily)}</span>
                    </div>
                    <div className="bg-background/40 p-1.5 rounded-lg border border-border/50">
                      <span className="text-muted-foreground block text-[8px]">Weekly</span>
                      <span className="font-bold text-foreground">{formatCurrency(reqWeekly)}</span>
                    </div>
                    <div className="bg-background/40 p-1.5 rounded-lg border border-border/50">
                      <span className="text-muted-foreground block text-[8px]">Monthly</span>
                      <span className="font-bold text-foreground">{formatCurrency(reqMonthly)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </div>

        {/* Dynamic transaction list styled as bank statement */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <History className="h-4 w-4 text-primary" /> Savings Ledger Statement
          </h3>

          {/* Search, Filter, Sort Controls Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-card/40 p-3 rounded-2xl border border-border">
            {/* Search Input */}
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search ledger notes..."
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                className="pl-9 bg-background/50 border-input text-xs h-9"
              />
            </div>

            {/* Type Filters */}
            <div className="flex gap-1 bg-background/30 p-0.5 rounded-xl border border-border/50">
              {(["all", "deposit", "withdrawal", "deleted"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setLedgerTypeFilter(t)}
                  className={cn(
                    "flex-1 text-[10px] font-bold py-1.5 px-2 rounded-lg transition-all capitalize",
                    ledgerTypeFilter === t
                      ? "bg-primary text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/40"
                  )}
                >
                  {t === "all" ? "All" : t === "deposit" ? "Deposits" : t === "withdrawal" ? "Withdrawals" : "Deleted"}
                </button>
              ))}
            </div>

            {/* Sort Order Select */}
            <div>
              <Select value={ledgerSort} onValueChange={(val: any) => setLedgerSort(val)}>
                <SelectTrigger className="bg-background/50 border-input text-xs h-9">
                  <SelectValue placeholder="Sort order" />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  <SelectItem value="date-desc">Newest First</SelectItem>
                  <SelectItem value="date-asc">Oldest First</SelectItem>
                  <SelectItem value="amount-desc">Amount: High to Low</SelectItem>
                  <SelectItem value="amount-asc">Amount: Low to High</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {displayTransactions.length === 0 ? (
            <Card className="glass-card border-border p-8 text-center text-xs text-muted-foreground">
              No matching Gullak transactions found.
            </Card>
          ) : (
            <div className="space-y-3">
              {displayTransactions.map((tx) => {
                const isPending = (tx as any).isPending;
                return (
                  <Card key={tx.id} className="glass-card border-border p-3.5 hover:border-primary/20 transition-all">
                    <div className="flex items-center justify-between gap-4">
                      {/* Left: Icon and core text details */}
                      <div className="flex items-center gap-3">
                        <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 border ${
                          tx.type === "deposit"
                            ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                            : "bg-red-500/10 text-red-500 border-red-500/20"
                        }`}>
                          {tx.type === "deposit" ? (
                            <ArrowUpRight className="h-4 w-4" />
                          ) : (
                            <ArrowDownRight className="h-4 w-4" />
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-foreground capitalize flex items-center gap-2">
                            {tx.type === "deposit" ? "Savings Deposit" : "Savings Withdrawal"}
                            {tx.isDeleted ? (
                              <Badge variant="outline" className="text-[8px] px-1 py-0 border text-destructive bg-destructive/10 border-destructive/20 select-none">
                                Deleted
                              </Badge>
                            ) : (
                              <Badge variant="outline" className={`text-[8px] px-1 py-0 border select-none ${
                                isPending
                                  ? "text-amber-500 bg-amber-500/10 border-amber-500/20 animate-pulse"
                                  : "text-emerald-500 bg-emerald-500/10 border-emerald-500/20"
                              }`}>
                                {isPending ? "Pending" : "Synced"}
                              </Badge>
                            )}
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-1 max-w-[280px]" title={tx.notes}>
                            {tx.notes || "No notes provided."}
                          </p>
                          <span className="text-[9px] text-muted-foreground block mt-1">
                            {formatSafeDate(tx.date, "MMM dd, yyyy • hh:mm a")}
                          </span>
                        </div>
                      </div>

                      {/* Right: Amounts and actions trigger */}
                      <div className="flex items-center gap-4 text-right">
                        <div>
                          <div className={`text-xs font-bold ${
                            tx.type === "deposit" ? "text-emerald-500" : "text-red-400"
                          }`}>
                            {tx.type === "deposit" ? "+" : "-"}{formatCurrency(tx.amount)}
                          </div>
                          {!tx.isDeleted && (
                            <span className="text-[9px] text-muted-foreground block mt-0.5">
                              Balance: {formatCurrency(tx.runningBalance || 0)}
                            </span>
                          )}
                        </div>

                        <DropdownMenu>
                          <DropdownMenuTrigger render={
                            <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg hover:bg-muted" />
                          }>
                            <MoreVertical className="h-4 w-4 text-muted-foreground" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-[140px] premium-dropdown border-border">
                            {tx.isDeleted ? (
                              <>
                                <DropdownMenuItem
                                  onClick={() => handleOpenDetails(tx, tx.runningBalance || 0)}
                                  className="flex items-center gap-2 cursor-pointer text-xs font-semibold"
                                >
                                  <Eye className="h-3.5 w-3.5" /> View Details
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleRestoreTransaction(tx)}
                                  className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-emerald-500 hover:bg-emerald-500/10"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" /> Restore
                                </DropdownMenuItem>
                              </>
                            ) : (
                              <>
                                <DropdownMenuItem
                                  onClick={() => handleOpenDetails(tx, tx.runningBalance || 0)}
                                  className="flex items-center gap-2 cursor-pointer text-xs font-semibold"
                                >
                                  <Eye className="h-3.5 w-3.5" /> View Details
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleOpenEdit(tx)}
                                  className="flex items-center gap-2 cursor-pointer text-xs font-semibold"
                                >
                                  <Edit2 className="h-3.5 w-3.5" /> Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleOpenDelete(tx)}
                                  className="flex items-center gap-2 text-destructive cursor-pointer hover:bg-destructive/10 text-xs font-semibold"
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Delete
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Goal Configuration Modal */}
      <Dialog open={goalOpen} onOpenChange={setGoalOpen}>
        <DialogContent className="sm:max-w-[400px] premium-dropdown border-border">
          <DialogHeader>
            <DialogTitle>Configure Savings Goal & Lock</DialogTitle>
            <DialogDescription>
              Set your target milestones and optionally lock your savings to prevent impulsive withdrawals.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveGoal();
            }}
            className="space-y-4 py-2 text-xs text-foreground"
          >
            <div className="space-y-2">
              <Label htmlFor="goalVal">Savings Goal (INR)</Label>
              <Input
                id="goalVal"
                type="number"
                placeholder="10000.00"
                className="bg-background/50 text-xs"
                value={goalVal}
                onChange={(e) => setGoalVal(e.target.value)}
              />
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="targetDuration">Target Duration (Months)</Label>
                <Input
                  id="targetDuration"
                  type="number"
                  placeholder="12"
                  className="bg-background/50 text-xs"
                  value={durationVal}
                  onChange={(e) => setDurationVal(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="targetDelay">Stretch Delay (Months)</Label>
                <Input
                  id="targetDelay"
                  type="number"
                  placeholder="0"
                  className="bg-background/50 text-xs"
                  value={delayVal}
                  onChange={(e) => setDelayVal(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2 flex flex-col">
              <Label>Lock Savings Until (Optional)</Label>
              <div className="flex gap-2 items-center">
                <Popover>
                  <PopoverTrigger render={
                    <Button
                      variant="outline"
                      type="button"
                      className={`flex-1 justify-start text-left font-normal bg-background/50 border-input hover:bg-accent text-xs ${
                        !lockDate && "text-muted-foreground"
                      }`}
                    >
                      <CalendarIcon className="mr-1 h-3.5 w-3.5 shrink-0" />
                      <span>{lockDate ? format(lockDate, "MMM dd, yyyy") : "No lock set"}</span>
                    </Button>
                  } />
                  <PopoverContent className="w-auto p-0 border-border" align="start">
                    <Calendar
                      mode="single"
                      selected={lockDate || undefined}
                      onSelect={(date) => setLockDate(date || null)}
                      className="bg-card text-foreground"
                    />
                  </PopoverContent>
                </Popover>
                {lockDate && (
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => setLockDate(null)}
                    className="text-xs text-destructive shrink-0"
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>

            {/* Estimated timeline helper in modal */}
            <div className="bg-background/40 p-3 rounded-xl border border-border space-y-2">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Estimated Timeline Info</span>
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-muted-foreground">Expected Completion Date:</span>
                <span className="font-semibold text-foreground">
                  {format(modalExpectedCompletion, "MMM dd, yyyy")}
                </span>
              </div>
              <div className="flex justify-between items-center text-[11px]">
                <span className="text-muted-foreground">Remaining Time:</span>
                <span className="font-semibold text-foreground">
                  {modalRemainingTimeText}
                </span>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button variant="outline" type="button" onClick={() => setGoalOpen(false)} disabled={submitting}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save Settings"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deposit/Withdraw Dialog Modal with upgraded Multi-Step Warning & verification verification */}
      <Dialog open={actionType !== null} onOpenChange={() => setActionType(null)}>
        <DialogContent className="sm:max-w-[400px] premium-dropdown border-border">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (confirmStep === "input") {
                triggerTransactionVerify();
              } else {
                if (consentChecked && (!isLockedCurrently || confirmPassword)) {
                  executeTransaction();
                }
              }
            }}
          >
            {confirmStep === "input" ? (
              <>
                <DialogHeader>
                  <DialogTitle className="capitalize">{actionType} Money</DialogTitle>
                  <DialogDescription>
                    {actionType === "deposit"
                      ? "Drop coins into your Gullak. This logs an expense record to update balances."
                      : "Withdraw savings from Gullak. This logs an income record."}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-2 text-xs">
                  {/* Amount input */}
                  <div className="space-y-2">
                    <Label htmlFor="txAmount">Amount (INR)</Label>
                    <Input
                      id="txAmount"
                      type="number"
                      placeholder="0.00"
                      className="bg-background/50 text-xs"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      disabled={submitting}
                    />
                  </div>

                  {/* Description Notes */}
                  <div className="space-y-2">
                    <Label htmlFor="txNotes">Notes / Purpose</Label>
                    <Textarea
                      id="txNotes"
                      placeholder="e.g. Month 1 FD contribution, buying gifts..."
                      className="bg-background/50 resize-none h-16 text-xs"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                </div>
                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setActionType(null)}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    Next
                  </Button>
                </DialogFooter>
              </>
            ) : (
              // Safety Warning Consent & Re-authentication check step
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-amber-500">
                    <AlertOctagon className="h-5 w-5" /> Safety Consent Required
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Please review the financial impact on your savings and Guardian before authorizing this cash out.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2 text-xs leading-relaxed">
                  {/* Financial Impact HUD */}
                  <div className="bg-background/40 p-3 rounded-xl border border-border space-y-2">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Estimated impact</span>
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-muted-foreground">Amount:</span>
                      <span className="font-bold text-foreground">{formatCurrency(Number(amount))}</span>
                    </div>
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-muted-foreground">New Balance:</span>
                      <span className="font-bold text-foreground">
                        {formatCurrency(gullak.currentSavings)} → {formatCurrency(gullak.currentSavings - Number(amount))}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-muted-foreground">Goal Progress:</span>
                      <span className="font-bold text-foreground">
                        {progressPercent}% → {Math.max(0, Math.round(((gullak.currentSavings - Number(amount)) / (gullak.goalAmount || 1)) * 100))}%
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-muted-foreground">Teddy Health:</span>
                      <span className="font-bold text-red-400">
                        {teddyHealth} HP → {Math.max(0, teddyHealth - (isLockedCurrently ? 50 : 15))} HP
                      </span>
                    </div>
                  </div>

                  {/* Locked bypass verification */}
                  {isLockedCurrently ? (
                    <div className="p-3.5 rounded-xl border border-red-500/20 bg-red-500/10 text-red-400 space-y-3">
                      <div className="flex items-start gap-2">
                        <ShieldAlert className="h-4 w-4 shrink-0 text-red-500 mt-0.5 animate-pulse" />
                        <div>
                          <p className="text-[10px] leading-relaxed font-bold">
                            EMERGENCY BYPASS AUTHORIZATION REQUIRED
                          </p>
                          <p className="text-[9px] leading-relaxed text-red-400/90 mt-0.5">
                            Your savings vault is locked until {formatSafeDate(gullak.lockedUntil, "MMM dd, yyyy")}. To break the lock contract, verify your identity with your account password.
                          </p>
                        </div>
                      </div>
                      
                      {/* Secure Password Verification input */}
                      <div className="space-y-1">
                        <Label htmlFor="authPass" className="text-[9px] font-bold text-red-400">Verify Password</Label>
                        <Input
                          id="authPass"
                          type="password"
                          placeholder="Re-enter password to authorize"
                          className="bg-background/40 text-xs text-foreground border-red-500/20 focus-visible:ring-red-500"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          disabled={submitting}
                        />
                      </div>

                      <div className="flex items-start gap-2 pt-1">
                        <input
                          type="checkbox"
                          id="bypassCheck"
                          className="h-3.5 w-3.5 accent-red-500 rounded cursor-pointer mt-0.5"
                          checked={consentChecked}
                          onChange={(e) => setConsentChecked(e.target.checked)}
                        />
                        <Label htmlFor="bypassCheck" className="text-[9px] text-red-400 font-bold select-none cursor-pointer leading-normal">
                          I break my locked savings commitment and accept the penalty on Teddy&apos;s health.
                        </Label>
                      </div>
                    </div>
                  ) : (
                    // Unlocked consent checkbox
                    <div className="flex items-start gap-2 bg-amber-500/5 p-3 rounded-xl border border-amber-500/10">
                      <input
                        type="checkbox"
                        id="unlockedCheck"
                        className="h-3.5 w-3.5 accent-amber-500 rounded cursor-pointer mt-0.5 shrink-0"
                        checked={consentChecked}
                        onChange={(e) => setConsentChecked(e.target.checked)}
                      />
                      <Label htmlFor="unlockedCheck" className="text-[10px] text-muted-foreground leading-normal cursor-pointer select-none">
                        I understand this withdrawal takes me further away from my goal and will stress my Teddy Bear Guardian.
                      </Label>
                    </div>
                  )}
                </div>

                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirmStep("input")}
                    disabled={submitting}
                  >
                    Back
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      submitting ||
                      !consentChecked ||
                      (isLockedCurrently && !confirmPassword)
                    }
                    className={`min-w-[120px] ${
                      isLockedCurrently ? "bg-red-500 text-white hover:bg-red-600" : ""
                    }`}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Verifying...
                      </>
                    ) : isLockedCurrently ? (
                      "Bypass & Withdraw"
                    ) : (
                      "Authorize Withdraw"
                    )}
                  </Button>
                </DialogFooter>
              </>
            )}
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Transaction Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-[400px] premium-dropdown border-border">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveEdit();
            }}
          >
            <DialogHeader>
              <DialogTitle>Edit Gullak Transaction</DialogTitle>
              <DialogDescription>
                Modify the savings logs. This automatically synchronizes with related cash ledger entries.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2 text-xs">
              <div className="space-y-2">
                <Label htmlFor="editTxAmount">Amount (INR)</Label>
                <Input
                  id="editTxAmount"
                  type="number"
                  placeholder="0.00"
                  className="bg-background/50 text-xs"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div className="space-y-2 flex flex-col">
                <Label>Transaction Date</Label>
                <Popover>
                  <PopoverTrigger render={
                    <Button
                      variant="outline"
                      type="button"
                      className="w-full justify-start text-left font-normal bg-background/50 border-input hover:bg-accent text-xs"
                      disabled={submitting}
                    >
                      <CalendarIcon className="mr-1 h-3.5 w-3.5 shrink-0" />
                      <span>{format(editDate, "MMM dd, yyyy")}</span>
                    </Button>
                  } />
                  <PopoverContent className="w-auto p-0 border-border" align="start">
                    <Calendar
                      mode="single"
                      selected={editDate}
                      onSelect={(date) => setEditDate(date || new Date())}
                      className="bg-card text-foreground"
                    />
                  </PopoverContent>
                </Popover>
              </div>
              <div className="space-y-2">
                <Label htmlFor="editTxNotes">Notes / Purpose</Label>
                <Textarea
                  id="editTxNotes"
                  placeholder="Notes..."
                  className="bg-background/50 resize-none h-16 text-xs"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)} disabled={submitting}>Cancel</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-[380px] premium-dropdown border-border">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDeleteConfirm();
            }}
          >
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <ShieldAlert className="h-5 w-5" /> Delete this transaction?
              </DialogTitle>
              <DialogDescription className="text-xs pt-1.5 leading-relaxed">
                This action cannot be undone. Removing this transaction will delete its linked cash ledger record and recalculate Gullak configurations.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)} disabled={submitting}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={submitting}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* View Details Modal */}
      <Dialog open={txDetailsOpen} onOpenChange={setTxDetailsOpen}>
        <DialogContent className="sm:max-w-[400px] premium-dropdown border-border select-none">
          <DialogHeader>
            <DialogTitle>Gullak Transaction Details</DialogTitle>
            <DialogDescription>
              Detailed view of selected savings entry.
            </DialogDescription>
          </DialogHeader>
          {detailTx && (
            <div className="space-y-4 py-2 text-xs">
              <div className="grid grid-cols-2 gap-4 border-b border-border/50 pb-3">
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Transaction Type</span>
                  <p className="font-semibold text-foreground capitalize mt-0.5">{detailTx.type}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Amount</span>
                  <p className={`font-bold mt-0.5 ${detailTx.type === "deposit" ? "text-emerald-500" : "text-primary"}`}>
                    {detailTx.type === "deposit" ? "+" : "-"}{formatCurrency(detailTx.amount)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 border-b border-border/50 pb-3">
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Transaction Date</span>
                  <p className="font-semibold text-foreground mt-0.5">{formatSafeDate(detailTx.date, "MMMM dd, yyyy • hh:mm a")}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Running Balance</span>
                  <p className="font-semibold text-foreground mt-0.5">{formatCurrency(detailTx.runningBalance)}</p>
                </div>
              </div>
              <div className="border-b border-border/50 pb-3">
                <span className="text-[10px] font-bold text-muted-foreground uppercase">Notes</span>
                <p className="font-semibold text-foreground mt-0.5 whitespace-pre-wrap leading-relaxed">{detailTx.notes || "N/A"}</p>
              </div>
              {detailTx.updatedAt && (
                <div>
                  <span className="text-[10px] font-bold text-muted-foreground uppercase">Last Updated</span>
                  <p className="font-semibold text-foreground mt-0.5">{formatSafeDate(detailTx.updatedAt, "MMMM dd, yyyy • hh:mm a")}</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter className="pt-1">
            <Button variant="outline" className="w-full sm:w-auto" onClick={() => setTxDetailsOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function GullakPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <GullakContent />
    </Suspense>
  );
}
