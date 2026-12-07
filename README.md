# Ticketflix

Movie ticket booking for theatres in Kerala and Dublin: pick a town, a film, a showtime and your seats.

This is a rewrite of the original 2023 PHP/MySQL project. It has the same three sides (customers, theatre owners, admin) on a current stack:

- **Web:** React 19, TypeScript, Vite, React Router, TanStack Query. Plain CSS, no UI kit.
- **API:** Node 22, Express 5, TypeScript, Zod validation, JWT session in an httpOnly cookie.
- **Data:** SQLite through Node's built-in `node:sqlite`, so there's no database server to install.

## Run it

```bash
npm install
npm run dev
```

The app runs at http://localhost:5180 and the API at http://localhost:4000. On first start, the API creates `server/data/ticketflix.db` and fills it with demo data.

Every demo account uses the password `ticketflix`:

| Role | Email |
| --- | --- |
| Customer on Plus | `arjun@ticketflix.test` |
| Customer | `jeena@ticketflix.test` |
| Theatre owner (Pan Cinemas, Alappuzha) | `pan@ticketflix.test` |
| Theatre owner (Liffey Picture House, Dublin) | `liffey@ticketflix.test` |
| Admin | `admin@ticketflix.test` |

The sign-in page has buttons that fill these in. To start over with fresh data, run `npm run reset-db`.

## What's in it

**Customers**
- Choose a town and see what's playing there, plus a coming-soon list
- A date strip with four daily shows (morning, matinee, first show, second show)
- A seat map with Classic, Prime and Gold tiers. Seats other people book or hold update live, via server-sent events.
- **Seat holds:** pressing Continue reserves your seats for 5 minutes, with a countdown. Other people see them as "on hold", and the seats are released if time runs out or you leave the page.
- The checkout shows the full price breakdown. Payment is simulated, and no card details are collected or stored.
- **Prices follow each cinema's currency:** rupees in Kerala and euro in Dublin. Amounts are stored in paise and cents.
- Tickets get a booking code and a **QR code**, and a booking can be cancelled up to 2 hours before the show
- **Plus** membership (₹199 or €4.99 a month): 10% off, no convenience fee, and booking 14 days ahead instead of 7

**Theatre owners**
- **Check in:** scan a ticket's QR code with the phone camera, or type the code. Each ticket only works once, only for today's shows, and only at the right theatre.
- A daily schedule grid (screens × show slots) for choosing what plays where
- Bookings for their theatre, plus seats-sold and revenue totals

**Admin**
- An overview with revenue and seats sold per movie
- Add, edit and delete movies, with poster upload
- Add theatres, creating or promoting the owner account
- Customer list with Plus status and spend, all bookings, and notices aimed at everyone, customers, Plus members or owners

## Tests

```bash
npm test
```

The tests run the real API against a temporary seeded database. They cover sign-in and roles, rupee and euro pricing, double booking, cancellations, the booking window, seat holds and check-in. GitHub Actions runs typecheck, tests and build on every push (`.github/workflows/ci.yml`).

## Production

```bash
npm run build
NODE_ENV=production PORT=8080 npm start
```

In production the API also serves the built frontend, so it runs as one process. Set `JWT_SECRET` and `DATA_DIR` there. Without `JWT_SECRET`, a secret is generated on first run and saved to the data directory.

## Layout

```
server/src
  app.ts            Express app: routes, static files
  index.ts          starts the server and the hold sweeper
  db.ts             schema + tiny query helpers
  pricing.ts        hall layout, tiers, fees: one source of truth
  auth.ts           scrypt hashing, JWT cookie, role guards
  live.ts           server-sent events for seat updates
  seats.ts          booked/held seat state and the 5-minute holds
  seed.ts           demo data
  routes/           auth, catalog, bookings, account (plus/notices), owner, admin
web/src
  pages/            one file per screen; admin/ holds the back office
  components/       layout, city picker, poster
  api.ts, lib.ts    fetch wrapper, types, formatting helpers
```

## What changed from the PHP version

- SQL injection fixed. All queries are parameterised, and every input is validated with Zod.
- Passwords use salted scrypt instead of unsalted MD5.
- No card numbers or CVVs are stored at all. The old app saved hashed CVVs in the bookings table.
- Double booking is impossible: a unique index on (show, date, seat) and a transaction guard every booking, and seat holds stop two people paying for the same seat.
- The old `home.php`/`plushome.php`/`booking.php`/`plusbooking.php` duplicates became one set of pages that adapts to the user.
