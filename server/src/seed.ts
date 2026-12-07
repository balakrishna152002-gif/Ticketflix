import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { hashPassword } from "./auth.js";
import { config } from "./config.js";
import { one, run, transaction } from "./db.js";
import { isoDate } from "./http.js";
import { quote, type Currency } from "./pricing.js";

// Demo data, carried over from the original PHP/MySQL dump and tidied up.
// Every demo account uses the password below; see README.
export const DEMO_PASSWORD = "ticketflix";

export async function seedIfEmpty() {
  if (one("SELECT 1 FROM users LIMIT 1")) return;

  mkdirSync(config.uploadsDir, { recursive: true });
  const posters = path.join(config.serverRoot, "seed-posters");
  if (existsSync(posters)) {
    for (const f of readdirSync(posters)) copyFileSync(path.join(posters, f), path.join(config.uploadsDir, f));
  }

  const hash = await hashPassword(DEMO_PASSWORD);
  const plusUntil = new Date();
  plusUntil.setDate(plusUntil.getDate() + 21);

  transaction(() => {
    const user = (name: string, email: string, role: string, phone = "", plus: string | null = null) =>
      run("INSERT INTO users (name, email, phone, password_hash, role, plus_until) VALUES (?, ?, ?, ?, ?, ?)", name, email, phone, hash, role, plus).id;

    user("Admin", "admin@ticketflix.test", "admin");
    const arjunOwner = user("Arjun Movies", "arjun.movies@ticketflix.test", "owner", "8848737794");
    const pOwner = user("Parvathy Suryan", "pmovies@ticketflix.test", "owner", "6282489436");
    const panOwner = user("Pan Cinemas", "pan@ticketflix.test", "owner", "8745547879");
    const arjun = user("Arjun Prakash", "arjun@ticketflix.test", "customer", "9874563210", isoDate(plusUntil));
    const jeena = user("Jeena", "jeena@ticketflix.test", "customer", "9874563211");

    const movie = (title: string, language: string, runtime: number, certificate: string, genre: string, synopsis: string, poster: string | null, status = "now", release: string | null = null) =>
      run(
        "INSERT INTO movies (title, language, runtime, certificate, genre, synopsis, poster, status, release_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        title, language, runtime, certificate, genre, synopsis, poster, status, release,
      ).id;

    const m2018 = movie("2018", "Malayalam", 150, "U/A", "Drama · Disaster", "Ordinary people across Kerala are pulled into the rescue effort when the 2018 floods arrive faster than anyone planned for.", "2018.jpg");
    const mValiban = movie("Malaikottai Vaaliban", "Malayalam", 155, "U/A", "Action · Fantasy", "An undefeated wandering wrestler moves from village to village, and every win brings a new enemy along with it.", "malaikotta.jpg");
    const mWick = movie("John Wick: Chapter 4", "English", 169, "A", "Action · Thriller", "The retired hitman takes his fight to the High Table, from Osaka to Berlin to the steps of Sacré-Cœur.", "john.jpg");
    const mNeymar = movie("Neymar", "Malayalam", 148, "U/A", "Comedy · Family", "Two friends and a very determined street dog get tangled up in a chase that nobody in the neighbourhood asked for.", "neymar.jpg");
    const inMonths = (n: number) => { const d = new Date(); d.setMonth(d.getMonth() + n); return isoDate(d); };
    movie("Mission: Impossible", "English", 0, "U/A", "Action · Spy", "", null, "soon", inMonths(1));
    movie("Oppenheimer", "English", 0, "U/A", "Drama · History", "", null, "soon", inMonths(2));

    const theatre = (owner: number, name: string, city: string, area: string, screens: number, currency: Currency = "INR") =>
      run("INSERT INTO theatres (owner_id, name, city, area, screens, currency) VALUES (?, ?, ?, ?, ?, ?)", owner, name, city, area, screens, currency).id;
    const tArjun = theatre(arjunOwner, "Arjun Movies", "Pathanamthitta", "Kadammanitta", 2);
    const tP = theatre(pOwner, "P Movies", "Pala", "Town centre", 2);
    const tPan = theatre(panOwner, "Pan Cinemas", "Alappuzha", "Mullakkal", 3);

    const shows: Record<string, number> = {};
    const show = (t: number, m: number, screen: number, slots: string[]) => {
      for (const slot of slots) shows[`${t}-${screen}-${slot}`] = run("INSERT INTO shows (theatre_id, movie_id, screen, slot) VALUES (?, ?, ?, ?)", t, m, screen, slot).id;
    };
    const ALL = ["10:30", "14:00", "18:00", "21:30"];
    show(tPan, m2018, 1, ALL);
    show(tPan, mValiban, 2, ALL);
    show(tPan, mNeymar, 3, ["14:00", "21:30"]);
    show(tArjun, mWick, 1, ALL);
    show(tArjun, m2018, 2, ["10:30", "18:00"]);
    show(tP, m2018, 1, ALL);
    show(tP, mValiban, 2, ALL);

    // Dublin: fictional cinemas in real neighbourhoods.
    const dublin = [
      { name: "Liffey Picture House", area: "Temple Bar", screens: 3, owner: "liffey@ticketflix.test", phone: "0871234501",
        plan: [[mWick, 1, ALL], [m2018, 2, ["14:00", "18:00"]], [mNeymar, 3, ["10:30", "21:30"]]] },
      { name: "Rathmines Lantern", area: "Rathmines", screens: 2, owner: "lantern@ticketflix.test", phone: "0871234502",
        plan: [[mValiban, 1, ["14:00", "21:30"]], [mWick, 2, ["18:00", "21:30"]]] },
      { name: "Smithfield Electric", area: "Smithfield", screens: 4, owner: "smithfield@ticketflix.test", phone: "0871234503",
        plan: [[mWick, 1, ALL], [m2018, 2, ALL], [mValiban, 3, ["18:00", "21:30"]], [mNeymar, 4, ["14:00", "18:00"]]] },
      { name: "Harbour Screen", area: "Dún Laoghaire", screens: 2, owner: "harbour@ticketflix.test", phone: "0871234504",
        plan: [[m2018, 1, ["14:00", "18:00", "21:30"]], [mWick, 2, ["18:00", "21:30"]]] },
      { name: "Northside Cinemas", area: "Swords", screens: 3, owner: "northside@ticketflix.test", phone: "0871234505",
        plan: [[mValiban, 1, ALL], [mNeymar, 2, ["10:30", "14:00", "18:00"]], [mWick, 3, ["21:30"]]] },
    ] as const;
    let tLiffey = 0;
    for (const c of dublin) {
      const t = theatre(user(c.name, c.owner, "owner", c.phone), c.name, "Dublin", c.area, c.screens, "EUR");
      tLiffey ||= t;
      for (const [movieId, screen, slots] of c.plan) show(t, movieId, screen, [...slots]);
    }

    // A few bookings so the seat maps and dashboards aren't empty.
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const book = (userId: number, key: string, date: string, seats: string[], plus: boolean, n: number) => {
      const s = one<{ id: number; movie_id: number; theatre_id: number; screen: number; slot: string; title: string; name: string; currency: Currency }>(
        "SELECT s.*, m.title, t.name, t.currency FROM shows s JOIN movies m ON m.id = s.movie_id JOIN theatres t ON t.id = s.theatre_id WHERE s.id = ?",
        shows[key]!,
      )!;
      const p = quote(seats, plus, s.currency);
      const id = run(
        `INSERT INTO bookings (ref, user_id, show_id, movie_id, theatre_id, movie_title, theatre_name, screen, show_date, slot, seats, subtotal, discount, fee, total, currency)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `TF-DEMO${n}`, userId, s.id, s.movie_id, s.theatre_id, s.title, s.name, s.screen, date, s.slot, seats.join(","), p.subtotal, p.discount, p.fee, p.total, s.currency,
      ).id;
      for (const seat of seats) run("INSERT INTO booked_seats (booking_id, show_id, show_date, seat) VALUES (?, ?, ?, ?)", id, s.id, date, seat);
    };
    const tmr = isoDate(tomorrow);
    book(arjun, `${tPan}-1-21:30`, tmr, ["I8", "I9"], true, 1);
    book(jeena, `${tPan}-1-21:30`, tmr, ["F4", "F5", "F6"], false, 2);
    book(jeena, `${tArjun}-1-18:00`, tmr, ["J12", "J13"], false, 3);
    book(arjun, `${tP}-2-14:00`, tmr, ["E9", "E10", "E11", "E12"], true, 4);
    book(jeena, `${tLiffey}-1-21:30`, tmr, ["H7", "H8"], false, 5);
    // Tonight's shows, so the owner check-in screen has something to scan.
    const today = isoDate(new Date());
    book(jeena, `${tPan}-1-21:30`, today, ["G10", "G11"], false, 6);
    book(arjun, `${tLiffey}-1-21:30`, today, ["J8", "J9"], true, 7);

    run("INSERT INTO notices (title, body, audience) VALUES (?, ?, ?)", "Welcome to the new Ticketflix", "Faster seat picking, live seat updates and cancellations up to 2 hours before the show.", "everyone");
    run("INSERT INTO notices (title, body, audience) VALUES (?, ?, ?)", "Plus members book first", "Plus members can now book up to 14 days ahead, a week before everyone else.", "plus");
    run("INSERT INTO notices (title, body, audience) VALUES (?, ?, ?)", "Update your weekend schedule", "Please confirm your Saturday and Sunday slots by Thursday evening.", "owners");
  });

  console.log(`Seeded demo data. Demo accounts use the password "${DEMO_PASSWORD}".`);
}
