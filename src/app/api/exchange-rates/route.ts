import { NextRequest, NextResponse } from "next/server";

/**
 * Fetches live exchange rates relative to `base` currency (default INR).
 * Uses EXCHANGE_RATE_API_KEY (ExchangeRate-API v6) if configured,
 * otherwise queries open Frankfurter / ER-API endpoints.
 * Never fabricates rates when upstream providers are unreachable.
 */
export async function GET(req: NextRequest) {
  const base = (req.nextUrl.searchParams.get("base") || "INR")
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 5);

  if (!base || base.length !== 3) {
    return NextResponse.json(
      { error: "Invalid base currency code" },
      { status: 400 }
    );
  }

  const apiKey = process.env.EXCHANGE_RATE_API_KEY;

  // 1. If ExchangeRate-API key is explicitly configured
  if (apiKey) {
    try {
      const res = await fetch(
        `https://v6.exchangerate-api.com/v6/${encodeURIComponent(apiKey)}/latest/${base}`,
        { next: { revalidate: 3600 } }
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.result === "success" && data?.conversion_rates) {
          return NextResponse.json({
            base,
            rates: data.conversion_rates,
            timestamp: data.time_last_update_utc || new Date().toISOString(),
            provider: "exchangerate-api",
          });
        }
      }
    } catch (err) {
      console.warn("Configured ExchangeRate-API failed:", err);
    }
  }

  // 2. Fallback to open Frankfurter API (ECB reference rates, supports INR, USD, EUR, GBP, etc.)
  try {
    const res = await fetch(
      `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}`,
      { next: { revalidate: 3600 } }
    );
    if (res.ok) {
      const data = await res.json();
      if (data?.rates) {
        return NextResponse.json({
          base,
          rates: { [base]: 1, ...data.rates },
          timestamp: data.date ? `${data.date}T00:00:00Z` : new Date().toISOString(),
          provider: "frankfurter-ecb",
        });
      }
    }
  } catch (err) {
    console.warn("Frankfurter API failed:", err);
  }

  // 3. Explicit unavailable response (never fabricate rates)
  return NextResponse.json(
    {
      base,
      rates: { [base]: 1 },
      timestamp: new Date().toISOString(),
      provider: "unavailable",
      unavailableReason:
        "Live exchange-rate service is currently unreachable or unconfigured. You may enter a manual conversion rate.",
    },
    { status: 200 }
  );
}
