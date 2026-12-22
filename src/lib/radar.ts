// The subscription radar's rules: what counts as a subscription and what a shared one costs you.
// Pure, no "@/" imports: `node src/lib/radar.test.ts` runs it.

export type Shared = { full_price?: number | null; shared_by?: number | null; my_share?: number | null; last_amount?: number | null; average_amount: number };

/** Full price and your part per charge. Same rule as home_average in migration 0034; change both together. */
export function shareOf(s: Shared) {
  const full = Number(s.full_price ?? s.last_amount ?? s.average_amount);
  const shared = s.my_share != null || (s.shared_by ?? 1) > 1;
  return { shared, full, mine: s.my_share != null ? Number(s.my_share) : shared ? full / s.shared_by! : Number(s.average_amount) };
}

/** Your part of one charge, or null when all of it is yours: not shared, or you only paid your own part to begin with. */
export function myAmount(amount: number, s: Shared): number | null {
  const { shared, full, mine } = shareOf(s);
  if (!shared || !(full > 0) || mine >= full || Math.abs(amount - mine) <= Math.abs(amount - full)) return null;
  return Math.round(amount * (mine / full) * 100) / 100;
}

// Repeats every month without being a subscription: rent, utilities, money for family, loans, savings.
const NOT_A_SUBSCRIPTION = new Set(["RENT_AND_UTILITIES", "FAMILY_SUPPORT", "LOAN_PAYMENTS", "CREDIT_CARD_PAYMENT", "SAVINGS", "TRANSFER_IN", "TRANSFER_OUT"]);
export const isSubscription = (s: { is_income: boolean; user_state: string | null; category: { key: string } | null }) =>
  !s.is_income && (s.user_state === "confirmed" || !NOT_A_SUBSCRIPTION.has(s.category?.key ?? ""));

/** Whole percent of income, one decimal under 10. Null when there is no income to compare with. */
export const percentOf = (part: number, income: number) => (income > 0 ? (part / income >= 0.1 ? Math.round((part / income) * 100) : Math.round((part / income) * 1000) / 10) : null);
