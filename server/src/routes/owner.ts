import { Router } from "express";
import { z } from "zod";
import { currentUser, requireUser } from "../auth.js";
import { all, one, run } from "../db.js";
import { HttpError, idParam, isoDate, notFound, parse } from "../http.js";
import { SLOT_IDS } from "../pricing.js";
import { BOOKING_SELECT, toBooking, type BookingRow } from "./bookings.js";
import { slotLabel, toMovie, type MovieRow } from "./catalog.js";

export const ownerRouter = Router();
ownerRouter.use(requireUser("owner"));

interface TheatreRow {
  id: number;
  owner_id: number;
  name: string;
  city: string;
  area: string;
  screens: number;
  currency: string;
}

function myTheatre(userId: number) {
  const t = one<TheatreRow>("SELECT * FROM theatres WHERE owner_id = ?", userId);
  if (!t) throw notFound("No theatre is linked to this account yet. Ask an admin to set one up.");
  return t;
}

ownerRouter.get("/theatre", (req, res) => {
  const t = myTheatre(currentUser(req).id);
  const today = isoDate(new Date());
  const shows = all<{ id: number; screen: number; slot: string; movie_id: number; title: string; today_booked: number }>(
    `SELECT s.id, s.screen, s.slot, s.movie_id, m.title,
            (SELECT COUNT(*) FROM booked_seats b WHERE b.show_id = s.id AND b.show_date = ?) AS today_booked
       FROM shows s JOIN movies m ON m.id = s.movie_id
      WHERE s.theatre_id = ? ORDER BY s.screen, s.slot`,
    today,
    t.id,
  );
  const movies = all<MovieRow>("SELECT * FROM movies WHERE status = 'now' ORDER BY title").map(toMovie);
  const totals = one<{ bookings: number; revenue: number }>(
    "SELECT COUNT(*) AS bookings, COALESCE(SUM(subtotal - discount), 0) AS revenue FROM bookings WHERE theatre_id = ? AND status = 'confirmed'",
    t.id,
  )!;
  res.json({
    theatre: { id: t.id, name: t.name, city: t.city, area: t.area, screens: t.screens, currency: t.currency },
    shows: shows.map((s) => ({ id: s.id, screen: s.screen, slot: s.slot, label: slotLabel(s.slot), movie: { id: s.movie_id, title: s.title }, todayBooked: s.today_booked })),
    movies,
    totals,
  });
});

const showBody = z.object({ movieId: idParam, screen: z.coerce.number().int().min(1), slot: z.enum(SLOT_IDS) });

// Putting a movie in a slot replaces whatever was there.
ownerRouter.put("/shows", (req, res) => {
  const t = myTheatre(currentUser(req).id);
  const body = parse(showBody, req.body);
  if (body.screen > t.screens) throw new HttpError(400, `${t.name} only has ${t.screens} screens.`);
  if (!one("SELECT 1 FROM movies WHERE id = ? AND status = 'now'", body.movieId)) throw new HttpError(400, "That movie isn't released yet.");
  const existing = one<{ id: number; movie_id: number }>("SELECT id, movie_id FROM shows WHERE theatre_id = ? AND screen = ? AND slot = ?", t.id, body.screen, body.slot);
  if (existing && existing.movie_id !== body.movieId) {
    const upcoming = one<{ n: number }>("SELECT COUNT(*) AS n FROM booked_seats WHERE show_id = ? AND show_date >= ?", existing.id, isoDate(new Date()))!;
    if (upcoming.n > 0) throw new HttpError(409, "People have already booked this slot. Remove it only after those shows are done.");
    run("UPDATE shows SET movie_id = ? WHERE id = ?", body.movieId, existing.id);
  } else if (!existing) {
    run("INSERT INTO shows (theatre_id, movie_id, screen, slot) VALUES (?, ?, ?, ?)", t.id, body.movieId, body.screen, body.slot);
  }
  res.status(204).end();
});

ownerRouter.delete("/shows/:id", (req, res) => {
  const t = myTheatre(currentUser(req).id);
  const id = parse(idParam, req.params.id);
  const show = one<{ id: number }>("SELECT id FROM shows WHERE id = ? AND theatre_id = ?", id, t.id);
  if (!show) throw notFound();
  const upcoming = one<{ n: number }>("SELECT COUNT(*) AS n FROM booked_seats WHERE show_id = ? AND show_date >= ?", id, isoDate(new Date()))!;
  if (upcoming.n > 0) throw new HttpError(409, "People have already booked this slot. Remove it only after those shows are done.");
  run("DELETE FROM shows WHERE id = ?", id);
  res.status(204).end();
});

const checkInBody = z.object({
  // Accept the bare code or anything containing it (e.g. a scanned URL).
  code: z.string().trim().transform((v, ctx) => {
    const m = /TF-[A-Z0-9]{4,12}/i.exec(v);
    if (!m) {
      ctx.addIssue({ code: "custom", message: "That doesn't look like a Ticketflix booking code" });
      return z.NEVER;
    }
    return m[0].toUpperCase();
  }),
});

ownerRouter.post("/checkin", (req, res) => {
  const t = myTheatre(currentUser(req).id);
  const { code } = parse(checkInBody, req.body);
  const row = one<BookingRow>(`${BOOKING_SELECT} WHERE b.ref = ? AND b.theatre_id = ?`, code, t.id);
  if (!row) throw new HttpError(404, `No booking ${code} at ${t.name}.`);
  const booking = toBooking(row);
  if (row.status === "cancelled") throw new HttpError(409, `${code} was cancelled.`);
  const today = isoDate(new Date());
  if (row.show_date !== today) {
    throw new HttpError(409, `${code} is for ${row.show_date < today ? "a past show" : "a later date"} (${row.show_date}, ${row.slot}).`);
  }
  if (row.checked_in_at) {
    res.status(409).json({ error: `${code} has already been checked in.`, booking });
    return;
  }
  run("UPDATE bookings SET checked_in_at = datetime('now') WHERE id = ?", row.id);
  res.json({ booking: toBooking(one<BookingRow>(`${BOOKING_SELECT} WHERE b.id = ?`, row.id)!) });
});

ownerRouter.get("/bookings", (req, res) => {
  const t = myTheatre(currentUser(req).id);
  const rows = all<BookingRow>(`${BOOKING_SELECT} WHERE b.theatre_id = ? ORDER BY b.show_date DESC, b.slot DESC, b.id DESC LIMIT 300`, t.id);
  res.json({ bookings: rows.map(toBooking) });
});
