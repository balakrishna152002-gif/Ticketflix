// Hall layout and pricing. The client renders the hall from this, so it is the single source of truth.
// All money is in minor units (paise / cents) so euro prices like €9.50 stay exact.

export const SLOTS = [
  { id: "10:30", label: "Morning" },
  { id: "14:00", label: "Matinee" },
  { id: "18:00", label: "First show" },
  { id: "21:30", label: "Second show" },
] as const;
export type SlotId = (typeof SLOTS)[number]["id"];
export const SLOT_IDS = SLOTS.map((s) => s.id) as [SlotId, ...SlotId[]];

export const ROWS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
export const SEATS_PER_ROW = 17;
/** Walkways sit after these seat numbers. */
export const AISLES_AFTER = [5, 12];

const TIER_ROWS = [
  { id: "classic", label: "Classic", rows: ["A", "B", "C"] },
  { id: "prime", label: "Prime", rows: ["D", "E", "F", "G", "H"] },
  { id: "gold", label: "Gold", rows: ["I", "J"] },
] as const;
type TierId = (typeof TIER_ROWS)[number]["id"];

export const CURRENCIES = {
  INR: { tiers: { classic: 14000, prime: 18000, gold: 22000 }, feePerSeat: 2500, plusMonthly: 19900 },
  EUR: { tiers: { classic: 950, prime: 1150, gold: 1400 }, feePerSeat: 100, plusMonthly: 499 },
} satisfies Record<string, { tiers: Record<TierId, number>; feePerSeat: number; plusMonthly: number }>;
export type Currency = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as [Currency, ...Currency[]];

export const MAX_SEATS = 10;
export const PLUS_DISCOUNT = 0.1;
export const BOOKING_WINDOW_DAYS = { regular: 7, plus: 14 };

export function asCurrency(code: string | null | undefined): Currency {
  return code && code in CURRENCIES ? (code as Currency) : "INR";
}

export function tiers(currency: Currency) {
  return TIER_ROWS.map((t) => ({ ...t, rows: [...t.rows], price: CURRENCIES[currency].tiers[t.id] }));
}

export function layout(currency: Currency) {
  return { rows: ROWS, seatsPerRow: SEATS_PER_ROW, aislesAfter: AISLES_AFTER, tiers: tiers(currency), maxSeats: MAX_SEATS };
}

export function isValidSeat(seat: string): boolean {
  const m = /^([A-Z])(\d{1,2})$/.exec(seat);
  if (!m) return false;
  const n = Number(m[2]);
  return ROWS.includes(m[1]!) && n >= 1 && n <= SEATS_PER_ROW;
}

export function seatPrice(seat: string, currency: Currency): number {
  const tier = TIER_ROWS.find((t) => (t.rows as readonly string[]).includes(seat[0]!));
  if (!tier) throw new Error(`No tier for seat ${seat}`);
  return CURRENCIES[currency].tiers[tier.id];
}

export function quote(seats: string[], isPlus: boolean, currency: Currency) {
  const subtotal = seats.reduce((sum, s) => sum + seatPrice(s, currency), 0);
  const discount = isPlus ? Math.round(subtotal * PLUS_DISCOUNT) : 0;
  const fee = isPlus ? 0 : CURRENCIES[currency].feePerSeat * seats.length;
  return { subtotal, discount, fee, total: subtotal - discount + fee };
}
