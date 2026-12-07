import { randomInt } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { currentUser, isPlus, requireUser } from "../auth.js";
import { all, one, run, transaction } from "../db.js";
import { HttpError, idParam, notFound, parse, showStart } from "../http.js";
import { MAX_SEATS, asCurrency, isValidSeat, quote } from "../pricing.js";
import { HOLD_MS, broadcast, heldSeats } from "../seats.js";
import { assertBookable, dateParam, loadShow, slotLabel } from "./catalog.js";

export const bookingsRouter = Router();
bookingsRouter.use(requireUser());

const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newRef() {
  let s = "";
  for (let i = 0; i < 6; i++) s += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
  return `TF-${s}`;
}

export interface BookingRow {
  id: number;
  ref: string;
  user_id: number;
  show_id: number | null;
  movie_id: number | null;
  theatre_id: number | null;
  movie_title: string;
  theatre_name: string;
  screen: number;
  show_date: string;
  slot: string;
  seats: string;
  subtotal: number;
  discount: number;
  fee: number;
  total: number;
  currency: string;
  status: "confirmed" | "cancelled";
  checked_in_at: string | null;
  created_at: string;
}

const CANCEL_CUTOFF_MS = 2 * 60 * 60 * 1000;

export function toBooking(b: BookingRow & { poster?: string | null; city?: string; area?: string; user_name?: string; user_email?: string }) {
  const starts = showStart(b.show_date, b.slot);
  return {
    ref: b.ref,
    movie: { id: b.movie_id, title: b.movie_title, poster: b.poster ? `/uploads/${b.poster}` : null },
    theatre: { id: b.theatre_id, name: b.theatre_name, city: b.city ?? "", area: b.area ?? "" },
    screen: b.screen,
    date: b.show_date,
    slot: b.slot,
    slotLabel: slotLabel(b.slot),
    seats: b.seats.split(","),
    subtotal: b.subtotal,
    discount: b.discount,
    fee: b.fee,
    total: b.total,
    currency: asCurrency(b.currency),
    status: b.status,
    checkedInAt: b.checked_in_at,
    createdAt: b.created_at,
    past: starts.getTime() < Date.now(),
    cancellable: b.status === "confirmed" && starts.getTime() - Date.now() > CANCEL_CUTOFF_MS,
    customer: b.user_name ? { name: b.user_name, email: b.user_email } : undefined,
  };
}

export const BOOKING_SELECT = `
  SELECT b.*, m.poster, t.city, t.area, u.name AS user_name, u.email AS user_email
    FROM bookings b
    LEFT JOIN movies m ON m.id = b.movie_id
    LEFT JOIN theatres t ON t.id = b.theatre_id
    JOIN users u ON u.id = b.user_id`;

const createBody = z.object({
  showId: idParam,
  date: z.iso.date(),
  seats: z
    .array(z.string().refine(isValidSeat, "Unknown seat"))
    .min(1, "Pick at least one seat")
    .max(MAX_SEATS, `You can book up to ${MAX_SEATS} seats at a time`),
});

bookingsRouter.post("/", (req, res) => {
  const user = currentUser(req);
  if (user.role !== "customer") throw new HttpError(403, "Use a customer account to book tickets.");
  const body = parse(createBody, req.body);
  const seats = [...new Set(body.seats)].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const plus = isPlus(user);
  assertBookable(body.date, plus);

  const show = one<{ id: number; movie_id: number; theatre_id: number; screen: number; slot: string; title: string; status: string; t_name: string; t_currency: string }>(
    `SELECT s.*, m.title, m.status, t.name AS t_name, t.currency AS t_currency FROM shows s
       JOIN movies m ON m.id = s.movie_id JOIN theatres t ON t.id = s.theatre_id WHERE s.id = ?`,
    body.showId,
  );
  if (!show || show.status !== "now") throw notFound("That show is no longer running.");
  if (showStart(body.date, show.slot).getTime() <= Date.now()) throw new HttpError(400, "This show has already started.");

  const currency = asCurrency(show.t_currency);
  const price = quote(seats, plus, currency);
  const ref = transaction(() => {
    const clash = all<{ seat: string }>(
      `SELECT seat FROM booked_seats WHERE show_id = ? AND show_date = ? AND seat IN (${seats.map(() => "?").join(",")})`,
      show.id,
      body.date,
      ...seats,
    );
    if (clash.length) {
      throw new HttpError(409, `Someone just booked ${clash.map((c) => c.seat).join(", ")}. Pick different seats.`);
    }
    const heldByOthers = heldSeats(show.id, body.date, user.id).filter((s) => seats.includes(s));
    if (heldByOthers.length) {
      throw new HttpError(409, `${heldByOthers.join(", ")} ${heldByOthers.length === 1 ? "is" : "are"} being booked by someone else right now.`);
    }
    let ref = newRef();
    while (one("SELECT 1 FROM bookings WHERE ref = ?", ref)) ref = newRef();
    const { id } = run(
      `INSERT INTO bookings (ref, user_id, show_id, movie_id, theatre_id, movie_title, theatre_name, screen, show_date, slot, seats, subtotal, discount, fee, total, currency)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ref,
      user.id,
      show.id,
      show.movie_id,
      show.theatre_id,
      show.title,
      show.t_name,
      show.screen,
      body.date,
      show.slot,
      seats.join(","),
      price.subtotal,
      price.discount,
      price.fee,
      price.total,
      currency,
    );
    for (const seat of seats) run("INSERT INTO booked_seats (booking_id, show_id, show_date, seat) VALUES (?, ?, ?, ?)", id, show.id, body.date, seat);
    run("DELETE FROM seat_holds WHERE show_id = ? AND show_date = ? AND user_id = ?", show.id, body.date, user.id);
    return ref;
  });

  broadcast(show.id, body.date);
  const row = one<BookingRow>(`${BOOKING_SELECT} WHERE b.ref = ?`, ref)!;
  res.status(201).json({ booking: toBooking(row) });
});

// ---- holds: seats reserved for HOLD_MS while the customer checks out ----

const holdBody = z.object({ showId: idParam, date: z.iso.date(), seats: createBody.shape.seats });

bookingsRouter.post("/hold", (req, res) => {
  const user = currentUser(req);
  if (user.role !== "customer") throw new HttpError(403, "Use a customer account to book tickets.");
  const body = parse(holdBody, req.body);
  const seats = [...new Set(body.seats)].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  assertBookable(body.date, isPlus(user));
  const show = loadShow(body.showId);
  if (showStart(body.date, show.slot).getTime() <= Date.now()) throw new HttpError(400, "This show has already started.");

  const expiresAt = Date.now() + HOLD_MS;
  transaction(() => {
    run("DELETE FROM seat_holds WHERE expires_at <= ?", Date.now());
    const placeholders = seats.map(() => "?").join(",");
    const booked = all<{ seat: string }>(
      `SELECT seat FROM booked_seats WHERE show_id = ? AND show_date = ? AND seat IN (${placeholders})`,
      show.id, body.date, ...seats,
    ).map((r) => r.seat);
    if (booked.length) throw new HttpError(409, `Someone just booked ${booked.join(", ")}. Pick different seats.`);
    const held = heldSeats(show.id, body.date, user.id).filter((s) => seats.includes(s));
    if (held.length) throw new HttpError(409, `${held.join(", ")} ${held.length === 1 ? "is" : "are"} being booked by someone else right now.`);
    // One hold per person per show: picking again replaces the old one.
    run("DELETE FROM seat_holds WHERE show_id = ? AND show_date = ? AND user_id = ?", show.id, body.date, user.id);
    for (const seat of seats) {
      run("INSERT INTO seat_holds (show_id, show_date, seat, user_id, expires_at) VALUES (?, ?, ?, ?, ?)", show.id, body.date, seat, user.id, expiresAt);
    }
  });
  broadcast(show.id, body.date);
  res.json({ hold: { seats, expiresAt } });
});

bookingsRouter.delete("/hold", (req, res) => {
  const user = currentUser(req);
  const showId = parse(idParam, req.query.showId);
  const date = parse(dateParam, req.query.date);
  const { changes } = run("DELETE FROM seat_holds WHERE show_id = ? AND show_date = ? AND user_id = ?", showId, date, user.id);
  if (changes) broadcast(showId, date);
  res.status(204).end();
});

bookingsRouter.get("/", (req, res) => {
  const user = currentUser(req);
  const rows = all<BookingRow>(`${BOOKING_SELECT} WHERE b.user_id = ? ORDER BY b.show_date DESC, b.slot DESC`, user.id);
  res.json({ bookings: rows.map(toBooking) });
});

function ownBooking(ref: string, userId: number) {
  const row = one<BookingRow>(`${BOOKING_SELECT} WHERE b.ref = ? AND b.user_id = ?`, ref.toUpperCase(), userId);
  if (!row) throw notFound("We couldn't find that booking.");
  return row;
}

bookingsRouter.get("/:ref", (req, res) => {
  res.json({ booking: toBooking(ownBooking(req.params.ref, currentUser(req).id)) });
});

bookingsRouter.post("/:ref/cancel", (req, res) => {
  const row = ownBooking(req.params.ref, currentUser(req).id);
  if (!toBooking(row).cancellable) throw new HttpError(400, "Bookings can be cancelled up to 2 hours before the show.");
  transaction(() => {
    run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", row.id);
    run("DELETE FROM booked_seats WHERE booking_id = ?", row.id);
  });
  if (row.show_id) broadcast(row.show_id, row.show_date);
  res.json({ booking: toBooking(one<BookingRow>(`${BOOKING_SELECT} WHERE b.id = ?`, row.id)!) });
});
