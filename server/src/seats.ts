import { all, run } from "./db.js";
import { publish } from "./live.js";

/** How long seats stay reserved while someone checks out. */
export const HOLD_MS = 5 * 60 * 1000;

export function takenSeats(showId: number, date: string): string[] {
  return all<{ seat: string }>("SELECT seat FROM booked_seats WHERE show_id = ? AND show_date = ?", showId, date).map((r) => r.seat);
}

/** Active holds for a show, optionally leaving out one user's own. */
export function heldSeats(showId: number, date: string, exceptUserId = 0): string[] {
  return all<{ seat: string }>(
    "SELECT seat FROM seat_holds WHERE show_id = ? AND show_date = ? AND expires_at > ? AND user_id != ?",
    showId,
    date,
    Date.now(),
    exceptUserId,
  ).map((r) => r.seat);
}

export function myHold(showId: number, date: string, userId: number) {
  const rows = all<{ seat: string; expires_at: number }>(
    "SELECT seat, expires_at FROM seat_holds WHERE show_id = ? AND show_date = ? AND user_id = ? AND expires_at > ? ORDER BY seat",
    showId,
    date,
    userId,
    Date.now(),
  );
  const seats = rows.map((r) => r.seat).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return rows.length ? { seats, expiresAt: rows[0]!.expires_at } : null;
}

/** Tell everyone looking at this show what's booked and what's held. Clients subtract their own hold. */
export function broadcast(showId: number, date: string) {
  publish(showId, date, { taken: takenSeats(showId, date), held: heldSeats(showId, date) });
}

/** Drop expired holds and refresh the seat maps they were on. */
export function sweepExpiredHolds() {
  const now = Date.now();
  const affected = all<{ show_id: number; show_date: string }>(
    "SELECT DISTINCT show_id, show_date FROM seat_holds WHERE expires_at <= ?",
    now,
  );
  if (!affected.length) return;
  run("DELETE FROM seat_holds WHERE expires_at <= ?", now);
  for (const a of affected) broadcast(a.show_id, a.show_date);
}
