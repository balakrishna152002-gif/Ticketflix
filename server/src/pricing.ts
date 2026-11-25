// Hall layout and pricing. The client renders the hall from this, so it is the single source of truth.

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

export const TIERS = [
  { id: "classic", label: "Classic", price: 140, rows: ["A", "B", "C"] },
  { id: "prime", label: "Prime", price: 180, rows: ["D", "E", "F", "G", "H"] },
  { id: "gold", label: "Gold", price: 220, rows: ["I", "J"] },
];

export const MAX_SEATS = 10;
export const FEE_PER_SEAT = 25;
export const PLUS_DISCOUNT = 0.1;
export const PLUS_MONTHLY = 199;
export const BOOKING_WINDOW_DAYS = { regular: 7, plus: 14 };

export function layout() {
  return { rows: ROWS, seatsPerRow: SEATS_PER_ROW, aislesAfter: AISLES_AFTER, tiers: TIERS, maxSeats: MAX_SEATS };
}

export function isValidSeat(seat: string): boolean {
  const m = /^([A-Z])(\d{1,2})$/.exec(seat);
  if (!m) return false;
  const n = Number(m[2]);
  return ROWS.includes(m[1]!) && n >= 1 && n <= SEATS_PER_ROW;
}

export function seatPrice(seat: string): number {
  const tier = TIERS.find((t) => t.rows.includes(seat[0]!));
  if (!tier) throw new Error(`No tier for seat ${seat}`);
  return tier.price;
}

export function quote(seats: string[], isPlus: boolean) {
  const subtotal = seats.reduce((sum, s) => sum + seatPrice(s), 0);
  const discount = isPlus ? Math.round(subtotal * PLUS_DISCOUNT) : 0;
  const fee = isPlus ? 0 : FEE_PER_SEAT * seats.length;
  return { subtotal, discount, fee, total: subtotal - discount + fee };
}
