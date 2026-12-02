"use client";

import { useEffect, useState } from "react";
import { getISTMonthBounds, getISTYearMonth, ISTMonthBounds } from "@/lib/date-utils";

/**
 * Dynamically tracks the current Asia/Kolkata calendar month and year.
 * Automatically updates when the month rolls over on focus, visibility change, or periodic check.
 */
export function useCurrentISTMonth(): ISTMonthBounds {
  const [monthBounds, setMonthBounds] = useState<ISTMonthBounds>(() => {
    const { year, month } = getISTYearMonth();
    return getISTMonthBounds(year, month);
  });

  useEffect(() => {
    const checkMonthRollover = () => {
      const { year, month, monthKey } = getISTYearMonth();
      setMonthBounds((prev) =>
        prev.monthKey === monthKey ? prev : getISTMonthBounds(year, month)
      );
    };

    const interval = setInterval(checkMonthRollover, 60_000);
    window.addEventListener("focus", checkMonthRollover);
    document.addEventListener("visibilitychange", checkMonthRollover);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", checkMonthRollover);
      document.removeEventListener("visibilitychange", checkMonthRollover);
    };
  }, []);

  return monthBounds;
}
