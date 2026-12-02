import { Timestamp } from "firebase/firestore";
import { format } from "date-fns";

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
  "createdAt",
  "updatedAt",
  "timestamp",
]);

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
 * Formats a date safely with date-fns, returning a fallback string if missing or invalid.
 */
export function formatSafeDate(
  value: unknown,
  pattern: string,
  fallback: string = "—"
): string {
  const d = toSafeDate(value);
  if (!d) return fallback;
  try {
    return format(d, pattern);
  } catch {
    return fallback;
  }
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
