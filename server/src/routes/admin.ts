import { randomUUID } from "node:crypto";
import { mkdirSync, unlink } from "node:fs";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { hashPassword, isPlus, requireUser, type UserRow } from "../auth.js";
import { config } from "../config.js";
import { all, one, run, transaction } from "../db.js";
import { HttpError, idParam, isoDate, notFound, parse } from "../http.js";
import { CURRENCY_CODES, asCurrency } from "../pricing.js";
import { BOOKING_SELECT, toBooking, type BookingRow } from "./bookings.js";
import { toMovie, type MovieRow } from "./catalog.js";

export const adminRouter = Router();
adminRouter.use(requireUser("admin"));

mkdirSync(config.uploadsDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadsDir,
    filename: (_req, file, cb) => cb(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase() || ".jpg"}`),
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|png|webp|avif)$/.test(file.mimetype)) cb(null, true);
    else cb(new HttpError(400, "Poster must be a JPG, PNG, WebP or AVIF image"));
  },
});

function removePoster(name: string | null) {
  if (name) unlink(path.join(config.uploadsDir, name), () => {});
}

adminRouter.get("/stats", (_req, res) => {
  const today = isoDate(new Date());
  const q = <T>(sql: string, ...p: string[]) => one<T>(sql, ...p)!;
  res.json({
    revenue: all<{ currency: string; amount: number }>(
      "SELECT currency, SUM(total) AS amount FROM bookings WHERE status = 'confirmed' GROUP BY currency ORDER BY currency",
    ),
    bookings: q<{ v: number }>("SELECT COUNT(*) AS v FROM bookings WHERE status = 'confirmed'").v,
    seatsToday: q<{ v: number }>("SELECT COUNT(*) AS v FROM booked_seats WHERE show_date = ?", today).v,
    customers: q<{ v: number }>("SELECT COUNT(*) AS v FROM users WHERE role = 'customer'").v,
    plusMembers: q<{ v: number }>("SELECT COUNT(*) AS v FROM users WHERE plus_until >= ?", today).v,
    theatres: q<{ v: number }>("SELECT COUNT(*) AS v FROM theatres").v,
    topMovies: all<{ title: string; seats: number }>(
      `SELECT b.movie_title AS title, COUNT(*) AS seats FROM booked_seats s JOIN bookings b ON b.id = s.booking_id
        GROUP BY b.movie_title ORDER BY seats DESC LIMIT 5`,
    ),
  });
});

// ---- movies ----

const movieBody = z.object({
  title: z.string().trim().min(1, "Title is required").max(80),
  language: z.string().trim().max(30).default(""),
  runtime: z.coerce.number().int().min(0).max(400).default(0),
  certificate: z.enum(["U", "U/A", "A", "S"]).default("U/A"),
  genre: z.string().trim().max(60).default(""),
  synopsis: z.string().trim().max(1000).default(""),
  status: z.enum(["now", "soon"]).default("now"),
  releaseDate: z.union([z.iso.date(), z.literal("")]).optional(),
  removePoster: z.enum(["true", "false"]).optional(),
});

adminRouter.get("/movies", (_req, res) => {
  const rows = all<MovieRow & { shows: number }>(
    "SELECT m.*, (SELECT COUNT(*) FROM shows s WHERE s.movie_id = m.id) AS shows FROM movies m ORDER BY m.status, m.title",
  );
  res.json({ movies: rows.map((m) => ({ ...toMovie(m), shows: m.shows })) });
});

adminRouter.post("/movies", upload.single("poster"), (req, res) => {
  const b = parse(movieBody, req.body);
  const { id } = run(
    "INSERT INTO movies (title, language, runtime, certificate, genre, synopsis, status, release_date, poster) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    b.title,
    b.language,
    b.runtime,
    b.certificate,
    b.genre,
    b.synopsis,
    b.status,
    b.releaseDate || null,
    req.file?.filename ?? null,
  );
  res.status(201).json({ movie: toMovie(one<MovieRow>("SELECT * FROM movies WHERE id = ?", id)!) });
});

adminRouter.put("/movies/:id", upload.single("poster"), (req, res) => {
  const id = parse(idParam, req.params.id);
  const existing = one<MovieRow>("SELECT * FROM movies WHERE id = ?", id);
  if (!existing) throw notFound();
  const b = parse(movieBody, req.body);
  let poster = existing.poster;
  if (req.file || b.removePoster === "true") {
    removePoster(existing.poster);
    poster = req.file?.filename ?? null;
  }
  run(
    "UPDATE movies SET title = ?, language = ?, runtime = ?, certificate = ?, genre = ?, synopsis = ?, status = ?, release_date = ?, poster = ? WHERE id = ?",
    b.title,
    b.language,
    b.runtime,
    b.certificate,
    b.genre,
    b.synopsis,
    b.status,
    b.releaseDate || null,
    poster,
    id,
  );
  res.json({ movie: toMovie(one<MovieRow>("SELECT * FROM movies WHERE id = ?", id)!) });
});

adminRouter.delete("/movies/:id", (req, res) => {
  const id = parse(idParam, req.params.id);
  const movie = one<MovieRow>("SELECT * FROM movies WHERE id = ?", id);
  if (!movie) throw notFound();
  const upcoming = one<{ n: number }>(
    "SELECT COUNT(*) AS n FROM bookings WHERE movie_id = ? AND status = 'confirmed' AND show_date >= ?",
    id,
    isoDate(new Date()),
  )!;
  if (upcoming.n) throw new HttpError(409, `${movie.title} has ${upcoming.n} upcoming bookings. Wait until those shows are over.`);
  run("DELETE FROM movies WHERE id = ?", id);
  removePoster(movie.poster);
  res.status(204).end();
});

// ---- theatres ----

const theatreBody = z.object({
  name: z.string().trim().min(2).max(60),
  city: z.string().trim().min(2).max(40),
  area: z.string().trim().max(60).default(""),
  screens: z.coerce.number().int().min(1).max(12),
  ownerName: z.string().trim().max(60).optional(),
  ownerEmail: z.email().trim().toLowerCase(),
  ownerPassword: z.string().min(8, "Owner password needs 8+ characters").optional().or(z.literal("")),
  currency: z.enum(CURRENCY_CODES).optional().or(z.literal("")),
});

adminRouter.get("/theatres", (_req, res) => {
  const rows = all<{ id: number; name: string; city: string; area: string; screens: number; currency: string; owner_name: string; owner_email: string; shows: number }>(
    `SELECT t.*, u.name AS owner_name, u.email AS owner_email,
            (SELECT COUNT(*) FROM shows s WHERE s.theatre_id = t.id) AS shows
       FROM theatres t JOIN users u ON u.id = t.owner_id ORDER BY t.city, t.name`,
  );
  res.json({
    theatres: rows.map((t) => ({ id: t.id, name: t.name, city: t.city, area: t.area, screens: t.screens, currency: t.currency, shows: t.shows, owner: { name: t.owner_name, email: t.owner_email } })),
  });
});

adminRouter.post("/theatres", async (req, res) => {
  const b = parse(theatreBody, req.body);
  const existing = one<UserRow>("SELECT * FROM users WHERE email = ?", b.ownerEmail);
  if (existing && existing.role !== "owner" && existing.role !== "customer") throw new HttpError(400, "That account can't own a theatre.");
  if (existing && one("SELECT 1 FROM theatres WHERE owner_id = ?", existing.id)) throw new HttpError(409, "That owner already runs a theatre.");
  if (!existing && !b.ownerPassword) throw new HttpError(400, "No account with that email yet. Set a password for the new owner.");
  const hash = existing ? null : await hashPassword(b.ownerPassword!);
  // A new theatre in a known town takes that town's currency unless told otherwise.
  const townCurrency = one<{ currency: string }>("SELECT currency FROM theatres WHERE city = ? COLLATE NOCASE LIMIT 1", b.city)?.currency;
  const currency = b.currency || asCurrency(townCurrency);

  const id = transaction(() => {
    let ownerId = existing?.id;
    if (existing) run("UPDATE users SET role = 'owner', plus_until = NULL WHERE id = ?", existing.id);
    else ownerId = run("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'owner')", b.ownerName || b.name, b.ownerEmail, hash!).id;
    return run("INSERT INTO theatres (owner_id, name, city, area, screens, currency) VALUES (?, ?, ?, ?, ?, ?)", ownerId!, b.name, b.city, b.area, b.screens, currency).id;
  });
  res.status(201).json({ id });
});

adminRouter.delete("/theatres/:id", (req, res) => {
  const id = parse(idParam, req.params.id);
  const t = one<{ id: number; name: string }>("SELECT id, name FROM theatres WHERE id = ?", id);
  if (!t) throw notFound();
  const upcoming = one<{ n: number }>(
    "SELECT COUNT(*) AS n FROM bookings WHERE theatre_id = ? AND status = 'confirmed' AND show_date >= ?",
    id,
    isoDate(new Date()),
  )!;
  if (upcoming.n) throw new HttpError(409, `${t.name} has ${upcoming.n} upcoming bookings.`);
  run("DELETE FROM theatres WHERE id = ?", id);
  res.status(204).end();
});

// ---- people & bookings ----

adminRouter.get("/bookings", (_req, res) => {
  const rows = all<BookingRow>(`${BOOKING_SELECT} ORDER BY b.created_at DESC, b.id DESC LIMIT 300`);
  res.json({ bookings: rows.map(toBooking) });
});

adminRouter.get("/members", (_req, res) => {
  const spend = new Map<number, { currency: string; amount: number }[]>();
  for (const r of all<{ user_id: number; currency: string; amount: number }>(
    "SELECT user_id, currency, SUM(total) AS amount FROM bookings WHERE status = 'confirmed' GROUP BY user_id, currency ORDER BY currency",
  )) {
    spend.set(r.user_id, [...(spend.get(r.user_id) ?? []), { currency: r.currency, amount: r.amount }]);
  }
  const rows = all<UserRow & { bookings: number }>(
    `SELECT u.*, COUNT(b.id) AS bookings
       FROM users u LEFT JOIN bookings b ON b.user_id = u.id AND b.status = 'confirmed'
      WHERE u.role = 'customer' GROUP BY u.id ORDER BY u.created_at DESC`,
  );
  res.json({
    members: rows.map((u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, plus: isPlus(u), plusUntil: u.plus_until, joined: u.created_at, bookings: u.bookings, spent: spend.get(u.id) ?? [] })),
  });
});

// ---- notices ----

const noticeBody = z.object({
  title: z.string().trim().min(2).max(80),
  body: z.string().trim().min(2).max(600),
  audience: z.enum(["everyone", "customers", "plus", "owners"]),
});

adminRouter.post("/notices", (req, res) => {
  const b = parse(noticeBody, req.body);
  const { id } = run("INSERT INTO notices (title, body, audience) VALUES (?, ?, ?)", b.title, b.body, b.audience);
  res.status(201).json({ id });
});

adminRouter.delete("/notices/:id", (req, res) => {
  run("DELETE FROM notices WHERE id = ?", parse(idParam, req.params.id));
  res.status(204).end();
});
