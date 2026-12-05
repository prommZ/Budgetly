import { Timestamp } from "firebase/firestore";
import { format } from "date-fns";

export const APP_TIMEZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30 (fixed, no DST)

export interface SerializedTimestamp {
  type?: string;
  seconds?: number;
  nanoseconds?: number;
  _seconds?: number;
  _nanoseconds?: number;
}

export type DateInput =
  | Timestamp
  | Date
  | string
  | number
  | SerializedTimestamp
  | { toDate: () => Date }
  | { toMillis: () => number }
  | null
  | undefined;

export interface ISTMonthBounds {
  year: number;
  month: number; // 1..12
  monthKey: string; // YYYY-MM
  label: string; // e.g. "December 2026"
  start: Date;
  endExclusive: Date;
  startTimestamp: Timestamp;
  endTimestamp: Timestamp;
}

export interface ISTPeriodBounds {
  start: Date;
  endExclusive: Date;
  startTimestamp: Timestamp;
  endTimestamp: Timestamp;
  monthKeys: string[];
  label: string;
}

const TIMESTAMP_OBJECT_KEYS = new Set([
  "type",
  "seconds",
  "nanoseconds",
  "_seconds",
  "_nanoseconds",
]);

const DOCUMENT_DATE_FIELDS = new Set([
  "date",
  "dueDate",
  "returnDate",
  "purchaseDate",
  "maturityDate",
  "lockedUntil",
  "goalStartDate",
  "startDate",
  "endDate",
  "nextRenewalDate",
  "lastPaidDate",
  "targetDate",
  "snapshotDate",
  "unlockedAt",
  "createdAt",
  "updatedAt",
  "timestamp",
]);

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function logInvalidDate(context: string, value: unknown): void {
  const valueType = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  const shape =
    value && typeof value === "object"
      ? Object.keys(value as Record<string, unknown>).slice(0, 6).join(",")
      : undefined;
  console.warn(
    `[Budgetly Date] Unable to parse date value (${context}): type=${valueType}${
      shape ? ` keys=[${shape}]` : ""
    }`
  );
}

/**
 * Checks whether a plain object represents a serialized Firestore Timestamp
 * (e.g., from JSON.stringify of a Timestamp or Firebase Admin serialization).
 */
export function isSerializedTimestamp(value: unknown): value is SerializedTimestamp {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  if (value instanceof Date || value instanceof Timestamp) {
    return false;
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) return false;

  if (!keys.every((k) => TIMESTAMP_OBJECT_KEYS.has(k))) {
    return false;
  }

  if ("type" in record && record.type !== "firestore/timestamp/1.0") {
    return false;
  }

  const seconds =
    typeof record.seconds === "number"
      ? record.seconds
      : typeof record._seconds === "number"
      ? record._seconds
      : undefined;

  if (seconds === undefined || !Number.isFinite(seconds)) {
    return false;
  }

  const nanoseconds =
    "nanoseconds" in record
      ? record.nanoseconds
      : "_nanoseconds" in record
      ? record._nanoseconds
      : 0;

  return typeof nanoseconds === "number" && Number.isFinite(nanoseconds);
}

/**
 * Safely converts any supported date representation into a valid JS Date,
 * returning null for missing, null, undefined, or invalid values without
 * fabricating a fallback date.
 */
export function toSafeDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      logInvalidDate("invalid Date instance", value);
      return null;
    }
    return value;
  }

  if (value instanceof Timestamp) {
    try {
      const d = value.toDate();
      if (d instanceof Date && !Number.isNaN(d.getTime())) {
        return d;
      }
    } catch {
      logInvalidDate("Timestamp.toDate failed", value);
      return null;
    }
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;

    // Duck-typed Timestamp-like objects (e.g. across module boundaries)
    if (typeof obj.toDate === "function") {
      try {
        const d = (obj.toDate as () => unknown)();
        if (d instanceof Date && !Number.isNaN(d.getTime())) {
          return d;
        }
      } catch {
        logInvalidDate("object.toDate() threw", value);
        return null;
      }
    }

    if (typeof obj.toMillis === "function") {
      try {
        const ms = (obj.toMillis as () => unknown)();
        if (typeof ms === "number" && Number.isFinite(ms)) {
          const d = new Date(ms);
          if (!Number.isNaN(d.getTime())) {
            return d;
          }
        }
      } catch {
        logInvalidDate("object.toMillis() threw", value);
        return null;
      }
    }

    // Serialized Firestore Timestamp ({ seconds, nanoseconds } / { _seconds, _nanoseconds })
    const rawSeconds =
      typeof obj.seconds === "number"
        ? obj.seconds
        : typeof obj._seconds === "number"
        ? obj._seconds
        : undefined;

    if (rawSeconds !== undefined) {
      const rawNanos =
        typeof obj.nanoseconds === "number"
          ? obj.nanoseconds
          : typeof obj._nanoseconds === "number"
          ? obj._nanoseconds
          : 0;

      if (Number.isFinite(rawSeconds) && Number.isFinite(rawNanos)) {
        const ms = rawSeconds * 1000 + Math.trunc(rawNanos / 1_000_000);
        const d = new Date(ms);
        if (!Number.isNaN(d.getTime())) {
          return d;
        }
      }
      logInvalidDate("invalid serialized Timestamp", value);
      return null;
    }

    logInvalidDate("unrecognized object", value);
    return null;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      logInvalidDate("non-finite number", value);
      return null;
    }
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) {
      logInvalidDate("out-of-range numeric timestamp", value);
      return null;
    }
    return d;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;

    // Reject short bare integer strings like "1" or "42" which V8 parses as arbitrary years
    if (/^-?\d+$/.test(trimmed)) {
      if (trimmed.replace(/^-/, "").length >= 11) {
        const num = Number(trimmed);
        if (Number.isFinite(num)) {
          const d = new Date(num);
          if (!Number.isNaN(d.getTime())) {
            return d;
          }
        }
      }
      logInvalidDate("ambiguous numeric string", value);
      return null;
    }

    // Require at least one date-like separator or ISO marker to prevent V8 quirks like "foo 1" -> 2001
    if (!/[-/:T]|GMT|UTC|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/i.test(trimmed)) {
      logInvalidDate("unrecognized date string", value);
      return null;
    }

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      logInvalidDate("invalid date string", value);
      return null;
    }
    return parsed;
  }

  logInvalidDate("unsupported type", value);
  return null;
}

/**
 * Safely returns epoch milliseconds for any supported date representation,
 * or null if the date is missing or invalid.
 */
export function toSafeMillis(value: unknown): number | null {
  if (value instanceof Timestamp) {
    try {
      const ms = value.toMillis();
      return Number.isFinite(ms) ? ms : null;
    } catch {
      return null;
    }
  }
  const d = toSafeDate(value);
  return d ? d.getTime() : null;
}

/**
 * Safely converts any valid date representation into a Firestore Timestamp,
 * returning null if the value is missing or invalid.
 */
export function toFirestoreTimestamp(value: unknown): Timestamp | null {
  if (value instanceof Timestamp) {
    return value;
  }

  if (isSerializedTimestamp(value)) {
    const rawSeconds =
      typeof value.seconds === "number" ? value.seconds : (value._seconds as number);
    const rawNanos =
      typeof value.nanoseconds === "number"
        ? value.nanoseconds
        : typeof value._nanoseconds === "number"
        ? value._nanoseconds
        : 0;
    const sec = Math.trunc(rawSeconds);
    const nanos = Math.trunc(rawNanos);
    if (nanos >= 0 && nanos < 1_000_000_000) {
      try {
        return new Timestamp(sec, nanos);
      } catch {
        // Fall through to Date conversion if seconds are out of Timestamp bounds
      }
    }
  }

  const d = toSafeDate(value);
  if (!d) return null;

  try {
    return Timestamp.fromDate(d);
  } catch {
    logInvalidDate("Timestamp.fromDate out of range", value);
    return null;
  }
}

/**
 * Returns IST wall-clock components for a UTC Date instant.
 */
export function getISTDateParts(date: Date): {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hours: number;
  minutes: number;
  seconds: number;
} {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds(),
  };
}

/**
 * Builds a Date whose local wall-clock getters match Asia/Kolkata time
 * so date-fns format() produces deterministic IST output in any host timezone.
 */
export function toISTWallClockDate(date: Date): Date {
  const parts = getISTDateParts(date);
  return new Date(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hours,
    parts.minutes,
    parts.seconds,
    0
  );
}

/**
 * Formats a date safely with date-fns in Asia/Kolkata (IST),
 * returning a fallback string if missing or invalid.
 */
export function formatSafeDate(
  value: unknown,
  pattern: string,
  fallback: string = "—"
): string {
  const d = toSafeDate(value);
  if (!d) return fallback;
  try {
    return format(toISTWallClockDate(d), pattern);
  } catch {
    return fallback;
  }
}

export const formatISTDate = formatSafeDate;

/**
 * Formats a YYYY-MM month key into a human-readable label (e.g. "December 2026").
 */
export function formatMonthKeyLabel(monthKey: string): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey || "—";
  return `${MONTH_NAMES[parsed.month - 1]} ${parsed.year}`;
}

/**
 * Parses a "YYYY-MM" string into numeric year and 1-based month.
 */
export function parseMonthKey(monthKey: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec((monthKey || "").trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return null;
  }
  return { year, month };
}

/**
 * Builds a "YYYY-MM" key from numeric year and 1-based month.
 */
export function toMonthKey(year: number, month: number): string {
  const normalized = new Date(Date.UTC(year, month - 1, 1));
  const y = normalized.getUTCFullYear();
  const m = String(normalized.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Returns the current (or reference) year, 1-based month, YYYY-MM key, and label in Asia/Kolkata.
 */
export function getISTYearMonth(referenceDate: Date = new Date()): {
  year: number;
  month: number;
  monthKey: string;
  label: string;
} {
  const { year, month } = getISTDateParts(referenceDate);
  const monthKey = toMonthKey(year, month);
  return {
    year,
    month,
    monthKey,
    label: formatMonthKeyLabel(monthKey),
  };
}

/**
 * Returns exact IST month boundaries:
 * - start: First day of selected month at 00:00:00.000 IST
 * - endExclusive: First day of next month at 00:00:00.000 IST (exclusive)
 */
export function getISTMonthBounds(year: number, month: number): ISTMonthBounds {
  const startMs = Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endMs = Date.UTC(year, month, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  const start = new Date(startMs);
  const endExclusive = new Date(endMs);
  const monthKey = toMonthKey(year, month);
  return {
    year,
    month,
    monthKey,
    label: formatMonthKeyLabel(monthKey),
    start,
    endExclusive,
    startTimestamp: Timestamp.fromDate(start),
    endTimestamp: Timestamp.fromDate(endExclusive),
  };
}

/**
 * Returns IST month boundaries for a "YYYY-MM" key (defaults to current IST month if malformed).
 */
export function getISTMonthBoundsFromKey(monthKey: string): ISTMonthBounds {
  const parsed = parseMonthKey(monthKey);
  if (parsed) {
    return getISTMonthBounds(parsed.year, parsed.month);
  }
  const current = getISTYearMonth();
  return getISTMonthBounds(current.year, current.month);
}

/**
 * Returns exact IST bounds for the previous calendar month relative to referenceDate.
 */
export function getISTPreviousMonthBounds(referenceDate: Date = new Date()): ISTMonthBounds {
  const { year, month } = getISTYearMonth(referenceDate);
  const prev = new Date(Date.UTC(year, month - 2, 1));
  return getISTMonthBounds(prev.getUTCFullYear(), prev.getUTCMonth() + 1);
}

/**
 * Returns exact IST bounds covering N consecutive calendar months ending with
 * the current IST month (e.g., n=3 in Dec 2026 => Oct, Nov, Dec 2026).
 */
export function getISTLastNMonthsBounds(
  monthsCount: number,
  referenceDate: Date = new Date()
): ISTPeriodBounds {
  const safeCount = Math.max(1, Math.trunc(monthsCount));
  const { year, month } = getISTYearMonth(referenceDate);
  const startUtc = new Date(Date.UTC(year, month - safeCount, 1));
  const startBounds = getISTMonthBounds(startUtc.getUTCFullYear(), startUtc.getUTCMonth() + 1);
  const endBounds = getISTMonthBounds(year, month);

  const monthKeys = getISTMonthKeysInRange(startBounds.start, endBounds.endExclusive);
  return {
    start: startBounds.start,
    endExclusive: endBounds.endExclusive,
    startTimestamp: startBounds.startTimestamp,
    endTimestamp: endBounds.endTimestamp,
    monthKeys,
    label:
      safeCount === 1
        ? endBounds.label
        : `${startBounds.label} – ${endBounds.label}`,
  };
}

/**
 * Returns exact IST day-level boundaries [00:00:00 IST on from, 00:00:00 IST on day after to)
 * using the calendar Year/Month/Day of the given Date inputs (avoiding UTC off-by-one shifts).
 */
export function getISTDayRangeBounds(from: Date, to: Date): ISTPeriodBounds {
  const fromUtcDay = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtcDay = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  const [startDate, endDate] = fromUtcDay <= toUtcDay ? [from, to] : [to, from];

  const startMs =
    Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 0, 0, 0, 0) -
    IST_OFFSET_MS;
  const endMs =
    Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() + 1, 0, 0, 0, 0) -
    IST_OFFSET_MS;

  const start = new Date(startMs);
  const endExclusive = new Date(endMs);
  const monthKeys = getISTMonthKeysInRange(start, endExclusive);

  return {
    start,
    endExclusive,
    startTimestamp: Timestamp.fromDate(start),
    endTimestamp: Timestamp.fromDate(endExclusive),
    monthKeys,
    label: `${formatSafeDate(start, "MMM dd, yyyy")} – ${formatSafeDate(
      new Date(endMs - 1),
      "MMM dd, yyyy"
    )}`,
  };
}

/**
 * Anchors a calendar-picked Date at 12:00:00 IST of its chosen calendar day
 * so storing it never shifts backward/forward across midnight in UTC/other timezones.
 */
export function toISTCalendarDate(pickedDate: Date): Date {
  const parts = getISTDateParts(new Date());
  const pickedY = pickedDate.getFullYear();
  const pickedM = pickedDate.getMonth() + 1;
  const pickedD = pickedDate.getDate();

  // Preserve current time-of-day if user picked today's IST date
  if (pickedY === parts.year && pickedM === parts.month && pickedD === parts.day) {
    return new Date();
  }

  return new Date(Date.UTC(pickedY, pickedM - 1, pickedD, 12, 0, 0, 0) - IST_OFFSET_MS);
}

/**
 * Checks whether a date value falls within [start, endExclusive) in milliseconds.
 */
export function isWithinISTBounds(value: unknown, start: Date, endExclusive: Date): boolean {
  const ms = toSafeMillis(value);
  if (ms === null) return false;
  return ms >= start.getTime() && ms < endExclusive.getTime();
}

/**
 * Extracts the "YYYY-MM" month key in Asia/Kolkata for any date value.
 */
export function getISTMonthKeyFromDate(value: unknown): string | null {
  const d = toSafeDate(value);
  if (!d) return null;
  const { year, month } = getISTDateParts(d);
  return toMonthKey(year, month);
}

/**
 * Lists all "YYYY-MM" month keys overlapping [start, endExclusive) in chronological order.
 */
export function getISTMonthKeysInRange(start: Date, endExclusive: Date): string[] {
  if (endExclusive.getTime() <= start.getTime()) return [];
  const startParts = getISTDateParts(start);
  const lastInclusive = new Date(endExclusive.getTime() - 1);
  const endParts = getISTDateParts(lastInclusive);

  const keys: string[] = [];
  let cursorYear = startParts.year;
  let cursorMonth = startParts.month;

  while (
    cursorYear < endParts.year ||
    (cursorYear === endParts.year && cursorMonth <= endParts.month)
  ) {
    keys.push(toMonthKey(cursorYear, cursorMonth));
    cursorMonth += 1;
    if (cursorMonth > 12) {
      cursorMonth = 1;
      cursorYear += 1;
    }
  }
  return keys;
}

/**
 * Null-safe descending date comparator (newest first; missing/invalid dates sorted last).
 */
export function compareDatesDesc(a: unknown, b: unknown): number {
  const aMs = toSafeMillis(a);
  const bMs = toSafeMillis(b);
  if (aMs === null && bMs === null) return 0;
  if (aMs === null) return 1;
  if (bMs === null) return -1;
  return bMs - aMs;
}

/**
 * Null-safe ascending date comparator (oldest first; missing/invalid dates sorted last).
 */
export function compareDatesAsc(a: unknown, b: unknown): number {
  const aMs = toSafeMillis(a);
  const bMs = toSafeMillis(b);
  if (aMs === null && bMs === null) return 0;
  if (aMs === null) return 1;
  if (bMs === null) return -1;
  return aMs - bMs;
}

/**
 * Recursively converts serialized Firestore Timestamp objects inside JSON payloads
 * back into genuine Firestore Timestamp instances.
 */
export function rehydrateTimestamps<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== "object") {
    return value;
  }

  if (value instanceof Timestamp || value instanceof Date) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => rehydrateTimestamps(item)) as unknown as T;
  }

  if (isSerializedTimestamp(value)) {
    const ts = toFirestoreTimestamp(value);
    return (ts ?? value) as unknown as T;
  }

  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }

  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    result[key] = rehydrateTimestamps(val);
  }
  return result as T;
}

/**
 * Normalizes known date fields on Firestore documents into genuine Timestamp instances
 * when they were stored in an alternative valid format (serialized map, Date, ISO string,
 * or numeric timestamp). Invalid or null values are preserved without fabricating dates.
 */
export function normalizeDocumentDates<T extends Record<string, unknown>>(doc: T): T {
  if (!doc || typeof doc !== "object") {
    return doc;
  }

  let changed = false;
  const copy: Record<string, unknown> = { ...doc };

  for (const field of DOCUMENT_DATE_FIELDS) {
    if (field in copy && copy[field] !== null && copy[field] !== undefined) {
      const current = copy[field];
      if (!(current instanceof Timestamp)) {
        const ts = toFirestoreTimestamp(current);
        if (ts) {
          copy[field] = ts;
          changed = true;
        }
      }
    }
  }

  if (Array.isArray(copy.repayments)) {
    let repaymentsChanged = false;
    const normalizedRepayments = copy.repayments.map((rep) => {
      if (rep && typeof rep === "object" && "date" in rep) {
        const repRecord = rep as Record<string, unknown>;
        if (
          repRecord.date !== null &&
          repRecord.date !== undefined &&
          !(repRecord.date instanceof Timestamp)
        ) {
          const ts = toFirestoreTimestamp(repRecord.date);
          if (ts) {
            repaymentsChanged = true;
            return { ...repRecord, date: ts };
          }
        }
      }
      return rep;
    });
    if (repaymentsChanged) {
      copy.repayments = normalizedRepayments;
      changed = true;
    }
  }

  return (changed ? copy : doc) as T;
}
