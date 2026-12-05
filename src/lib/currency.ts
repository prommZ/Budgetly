export interface SupportedCurrency {
  code: string;
  name: string;
  symbol: string;
  locale: string;
}

export const SUPPORTED_CURRENCIES: SupportedCurrency[] = [
  { code: "INR", name: "Indian Rupee", symbol: "₹", locale: "en-IN" },
  { code: "USD", name: "US Dollar", symbol: "$", locale: "en-US" },
  { code: "EUR", name: "Euro", symbol: "€", locale: "de-DE" },
  { code: "GBP", name: "British Pound", symbol: "£", locale: "en-GB" },
  { code: "AED", name: "UAE Dirham", symbol: "د.إ", locale: "en-AE" },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$", locale: "en-SG" },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$", locale: "en-CA" },
  { code: "AUD", name: "Australian Dollar", symbol: "A$", locale: "en-AU" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", locale: "ja-JP" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF", locale: "de-CH" },
];

export interface ExchangeRateQuote {
  base: string;
  rates: Record<string, number>;
  timestamp: string;
  provider: string;
  unavailableReason?: string;
}

export function getCurrencyMeta(code: string): SupportedCurrency {
  const upper = (code || "INR").toUpperCase();
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code === upper) || {
      code: upper,
      name: upper,
      symbol: upper,
      locale: "en-US",
    }
  );
}

export function formatMoney(amount: number, currency: string = "INR"): string {
  const meta = getCurrencyMeta(currency);
  try {
    return new Intl.NumberFormat(meta.locale, {
      style: "currency",
      currency: meta.code,
      minimumFractionDigits: meta.code === "JPY" ? 0 : 0,
      maximumFractionDigits: meta.code === "JPY" ? 0 : 2,
    }).format(Number.isFinite(amount) ? amount : 0);
  } catch {
    return `${meta.symbol} ${(Number.isFinite(amount) ? amount : 0).toFixed(2)}`;
  }
}

/**
 * Converts an amount from `fromCurrency` to `toCurrency` using an explicit rates table
 * relative to `ratesBase`. Never fabricates a rate if unavailable.
 */
export function convertCurrencyAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  ratesBase: string,
  rates: Record<string, number>
): { convertedAmount: number | null; rateUsed: number | null; unavailable: boolean } {
  const from = (fromCurrency || "INR").toUpperCase();
  const to = (toCurrency || "INR").toUpperCase();
  const base = (ratesBase || "INR").toUpperCase();

  if (from === to) {
    return { convertedAmount: amount, rateUsed: 1, unavailable: false };
  }

  const fromRate = from === base ? 1 : rates[from];
  const toRate = to === base ? 1 : rates[to];

  if (
    typeof fromRate !== "number" ||
    !Number.isFinite(fromRate) ||
    fromRate <= 0 ||
    typeof toRate !== "number" ||
    !Number.isFinite(toRate) ||
    toRate <= 0
  ) {
    return { convertedAmount: null, rateUsed: null, unavailable: true };
  }

  const rateUsed = toRate / fromRate;
  const converted = Math.round(amount * rateUsed * 100) / 100;
  return { convertedAmount: converted, rateUsed, unavailable: false };
}
