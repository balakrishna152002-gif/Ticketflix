import { Router } from "express";
import { z } from "zod";
import { isPlus } from "../auth.js";
import { all, one } from "../db.js";
import { HttpError, idParam, isoDate, notFound, parse, showStart } from "../http.js";
import { subscribe } from "../live.js";
import { BOOKING_WINDOW_DAYS, FEE_PER_SEAT, PLUS_DISCOUNT, PLUS_MONTHLY, ROWS, SEATS_PER_ROW, SLOTS, layout } from "../pricing.js";

export const catalogRouter = Router();

export interface MovieRow {
  id: number;
  title: string;
  language: string;
  runtime: number;
  certificate: string;
  genre: string;
  synopsis: string;
  poster: string | null;
  status: "now" | "soon";
  release_date: string | null;
}

export function toMovie(m: MovieRow) {
  return {
    id: m.id,
    title: m.title,
    language: m.language,
    runtime: m.runtime,
    certificate: m.certificate,
    genre: m.genre,
    synopsis: m.synopsis,
    poster: m.poster ? `/uploads/${m.poster}` : null,
    status: m.status,
    releaseDate: m.release_date,
  };
}

export function slotLabel(slot: string) {
  return SLOTS.find((s) => s.id === slot)?.label ?? slot;
}

export function takenSeats(showId: number, date: string): string[] {
  return all<{ seat: string }>("SELECT seat FROM booked_seats WHERE show_id = ? AND show_date = ?", showId, date).map((r) => r.seat);
}

const dateParam = z.iso.date("Pick a valid date");

catalogRouter.get("/meta", (_req, res) => {
  res.json({
    slots: SLOTS,
    feePerSeat: FEE_PER_SEAT,
    plusDiscount: PLUS_DISCOUNT,
    plusMonthly: PLUS_MONTHLY,
    bookingWindow: BOOKING_WINDOW_DAYS,
    today: isoDate(new Date()),
  });
});

catalogRouter.get("/cities", (_req, res) => {
  const rows = all<{ city: string; theatres: number }>(
    "SELECT city, COUNT(*) AS theatres FROM theatres GROUP BY city COLLATE NOCASE ORDER BY city",
  );
  res.json({ cities: rows });
});

catalogRouter.get("/movies", (req, res) => {
  const city = typeof req.query.city === "string" ? req.query.city : "";
  const nowShowing = city
    ? all<MovieRow>(
        `SELECT DISTINCT m.* FROM movies m
           JOIN shows s ON s.movie_id = m.id
           JOIN theatres t ON t.id = s.theatre_id
          WHERE m.status = 'now' AND t.city = ? COLLATE NOCASE
          ORDER BY m.title`,
        city,
      )
    : all<MovieRow>("SELECT * FROM movies WHERE status = 'now' ORDER BY title");
  const comingSoon = all<MovieRow>("SELECT * FROM movies WHERE status = 'soon' ORDER BY release_date IS NULL, release_date, title");
  res.json({ nowShowing: nowShowing.map(toMovie), comingSoon: comingSoon.map(toMovie) });
});

catalogRouter.get("/movies/:id", (req, res) => {
  const movie = one<MovieRow>("SELECT * FROM movies WHERE id = ?", parse(idParam, req.params.id));
  if (!movie) throw notFound("We couldn't find that movie.");
  res.json({ movie: toMovie(movie) });
});

catalogRouter.get("/movies/:id/showtimes", (req, res) => {
  const movieId = parse(idParam, req.params.id);
  const date = parse(dateParam, req.query.date);
  const city = String(req.query.city ?? "");
  const rows = all<{ id: number; screen: number; slot: string; theatre_id: number; name: string; area: string; city: string; booked: number }>(
    `SELECT s.id, s.screen, s.slot, t.id AS theatre_id, t.name, t.area, t.city,
            (SELECT COUNT(*) FROM booked_seats b WHERE b.show_id = s.id AND b.show_date = ?) AS booked
       FROM shows s JOIN theatres t ON t.id = s.theatre_id
      WHERE s.movie_id = ? AND (? = '' OR t.city = ? COLLATE NOCASE)
      ORDER BY t.name, s.slot`,
    date,
    movieId,
    city,
    city,
  );
  const capacity = ROWS.length * SEATS_PER_ROW;
  const now = Date.now();
  const theatres = new Map<number, { id: number; name: string; area: string; city: string; shows: unknown[] }>();
  for (const r of rows) {
    if (!theatres.has(r.theatre_id)) theatres.set(r.theatre_id, { id: r.theatre_id, name: r.name, area: r.area, city: r.city, shows: [] });
    theatres.get(r.theatre_id)!.shows.push({
      id: r.id,
      screen: r.screen,
      slot: r.slot,
      label: slotLabel(r.slot),
      seatsLeft: capacity - r.booked,
      capacity,
      started: showStart(date, r.slot).getTime() <= now,
    });
  }
  res.json({ date, theatres: [...theatres.values()] });
});

function loadShow(id: number) {
  const show = one<{ id: number; screen: number; slot: string; movie_id: number; theatre_id: number; t_name: string; t_area: string; t_city: string }>(
    `SELECT s.*, t.name AS t_name, t.area AS t_area, t.city AS t_city
       FROM shows s JOIN theatres t ON t.id = s.theatre_id WHERE s.id = ?`,
    id,
  );
  if (!show) throw notFound("That show is no longer running.");
  return show;
}

catalogRouter.get("/shows/:id", (req, res) => {
  const show = loadShow(parse(idParam, req.params.id));
  const date = parse(dateParam, req.query.date);
  const movie = one<MovieRow>("SELECT * FROM movies WHERE id = ?", show.movie_id)!;
  res.json({
    show: { id: show.id, screen: show.screen, slot: show.slot, label: slotLabel(show.slot), date, started: showStart(date, show.slot).getTime() <= Date.now() },
    movie: toMovie(movie),
    theatre: { id: show.theatre_id, name: show.t_name, area: show.t_area, city: show.t_city },
    layout: layout(),
    taken: takenSeats(show.id, date),
    pricing: { feePerSeat: FEE_PER_SEAT, plusDiscount: PLUS_DISCOUNT, plus: isPlus(req.user) },
  });
});

catalogRouter.get("/shows/:id/live", (req, res) => {
  const show = loadShow(parse(idParam, req.params.id));
  const date = parse(dateParam, req.query.date);
  subscribe(show.id, date, res);
});

/** Throws unless `date` is a day this user is allowed to book for. */
export function assertBookable(date: string, plus: boolean) {
  const today = isoDate(new Date());
  const limit = new Date();
  limit.setDate(limit.getDate() + (plus ? BOOKING_WINDOW_DAYS.plus : BOOKING_WINDOW_DAYS.regular) - 1);
  if (date < today) throw new HttpError(400, "That date has already passed.");
  if (date > isoDate(limit)) {
    throw new HttpError(400, plus ? "Bookings open 14 days ahead." : "Bookings open 7 days ahead. Plus members can book up to 14 days out.");
  }
}
