// End-to-end API tests against a fresh, seeded database in a temp folder.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const dataDir = mkdtempSync(path.join(tmpdir(), "ticketflix-test-"));
process.env.DATA_DIR = dataDir;
process.env.JWT_SECRET = "test-secret";

let server: Server;
let base = "";
let PASSWORD = "";

before(async () => {
  // Imported after DATA_DIR is set so config picks up the temp folder.
  const { createApp } = await import("./app.js");
  ({ DEMO_PASSWORD: PASSWORD } = await import("./seed.js"));
  const app = await createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  const { db } = await import("./db.js");
  db.close();
  rmSync(dataDir, { recursive: true, force: true });
});

/** A tiny client that keeps its own session cookie. */
function client() {
  let cookie = "";
  async function call<T = any>(method: string, url: string, body?: unknown): Promise<{ status: number; body: T }> {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0]!;
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined };
  }
  return {
    get: <T = any>(url: string) => call<T>("GET", url),
    post: <T = any>(url: string, body: unknown = {}) => call<T>("POST", url, body),
    del: <T = any>(url: string) => call<T>("DELETE", url),
    login: async (email: string) => {
      const r = await call("POST", "/auth/login", { email, password: PASSWORD });
      assert.equal(r.status, 200, `login ${email}`);
    },
  };
}

function isoDay(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString("en-CA");
}
const tomorrow = isoDay(1);

/** First show of a movie in a city, for tomorrow. */
async function findShow(city: string, theatreName?: string) {
  const anon = client();
  const movies = await anon.get(`/movies?city=${city}`);
  for (const m of movies.body.nowShowing) {
    const r = await anon.get(`/movies/${m.id}/showtimes?city=${city}&date=${tomorrow}`);
    const t = r.body.theatres.find((x: any) => !theatreName || x.name === theatreName);
    if (t?.shows.length) return t.shows[0].id as number;
  }
  throw new Error(`no show in ${city}`);
}

describe("auth", () => {
  test("signup, me, duplicate email, wrong password", async () => {
    const c = client();
    const r = await c.post("/auth/signup", { name: "Test Person", email: "new@example.com", password: "longenough" });
    assert.equal(r.status, 201);
    assert.equal((await c.get("/auth/me")).body.user.email, "new@example.com");
    assert.equal((await client().post("/auth/signup", { name: "Again", email: "NEW@example.com", password: "longenough" })).status, 409);
    assert.equal((await client().post("/auth/login", { email: "new@example.com", password: "nope-nope" })).status, 401);
  });

  test("roles are enforced", async () => {
    const c = client();
    await c.login("jeena@ticketflix.test");
    assert.equal((await c.get("/owner/theatre")).status, 403);
    assert.equal((await c.get("/admin/stats")).status, 403);
    assert.equal((await client().get("/bookings")).status, 401);
  });
});

describe("booking", () => {
  test("rupee prices, fee and Plus discount are computed on the server", async () => {
    const showId = await findShow("Alappuzha");
    const jeena = client();
    await jeena.login("jeena@ticketflix.test");
    // Classic A (₹140) + Gold J (₹220), ₹25 fee per seat, no Plus.
    const r = await jeena.post("/bookings", { showId, date: tomorrow, seats: ["A3", "J3"] });
    assert.equal(r.status, 201);
    assert.equal(r.body.booking.currency, "INR");
    assert.equal(r.body.booking.total, 14000 + 22000 + 2 * 2500);

    const arjun = client(); // on Plus: 10% off, no fee
    await arjun.login("arjun@ticketflix.test");
    const p = await arjun.post("/bookings", { showId, date: tomorrow, seats: ["A4"] });
    assert.equal(p.body.booking.total, 14000 - 1400);
  });

  test("Dublin cinemas charge in euro", async () => {
    const showId = await findShow("Dublin");
    const jeena = client();
    await jeena.login("jeena@ticketflix.test");
    const r = await jeena.post("/bookings", { showId, date: tomorrow, seats: ["D1", "D2"] });
    assert.equal(r.status, 201);
    assert.equal(r.body.booking.currency, "EUR");
    assert.equal(r.body.booking.total, 2 * 1150 + 2 * 100);
  });

  test("the same seat can't be booked twice", async () => {
    const showId = await findShow("Alappuzha");
    const a = client();
    const b = client();
    await a.login("jeena@ticketflix.test");
    await b.login("arjun@ticketflix.test");
    assert.equal((await a.post("/bookings", { showId, date: tomorrow, seats: ["C9"] })).status, 201);
    const clash = await b.post("/bookings", { showId, date: tomorrow, seats: ["C9", "C10"] });
    assert.equal(clash.status, 409);
    assert.match(clash.body.error, /C9/);
  });

  test("cancelling releases the seats", async () => {
    const showId = await findShow("Pala");
    const a = client();
    await a.login("jeena@ticketflix.test");
    const booked = await a.post("/bookings", { showId, date: tomorrow, seats: ["B5"] });
    assert.equal((await a.post(`/bookings/${booked.body.booking.ref}/cancel`)).status, 200);
    const seatMap = await client().get(`/shows/${showId}?date=${tomorrow}`);
    assert.ok(!seatMap.body.taken.includes("B5"));
    const b = client();
    await b.login("arjun@ticketflix.test");
    assert.equal((await b.post("/bookings", { showId, date: tomorrow, seats: ["B5"] })).status, 201);
  });

  test("bookings past the window are refused unless you're on Plus", async () => {
    const showId = await findShow("Alappuzha");
    const day10 = isoDay(10);
    const jeena = client();
    await jeena.login("jeena@ticketflix.test");
    assert.equal((await jeena.post("/bookings", { showId, date: day10, seats: ["E1"] })).status, 400);
    const arjun = client();
    await arjun.login("arjun@ticketflix.test");
    assert.equal((await arjun.post("/bookings", { showId, date: day10, seats: ["E1"] })).status, 201);
  });
});

describe("seat holds", () => {
  test("held seats are blocked for others until booked or released", async () => {
    const showId = await findShow("Dublin");
    const jeena = client();
    const arjun = client();
    await jeena.login("jeena@ticketflix.test");
    await arjun.login("arjun@ticketflix.test");

    const hold = await jeena.post("/bookings/hold", { showId, date: tomorrow, seats: ["F1", "F2"] });
    assert.equal(hold.status, 200);
    assert.ok(hold.body.hold.expiresAt > Date.now());

    // Others see the seats as held; the holder doesn't.
    assert.deepEqual((await arjun.get(`/shows/${showId}?date=${tomorrow}`)).body.held.sort(), ["F1", "F2"]);
    const own = (await jeena.get(`/shows/${showId}?date=${tomorrow}`)).body;
    assert.deepEqual(own.held, []);
    assert.deepEqual(own.hold.seats, ["F1", "F2"]);

    assert.equal((await arjun.post("/bookings/hold", { showId, date: tomorrow, seats: ["F2", "F3"] })).status, 409);
    assert.equal((await arjun.post("/bookings", { showId, date: tomorrow, seats: ["F1"] })).status, 409);

    // Releasing frees them.
    assert.equal((await jeena.del(`/bookings/hold?showId=${showId}&date=${tomorrow}`)).status, 204);
    assert.equal((await arjun.post("/bookings/hold", { showId, date: tomorrow, seats: ["F1"] })).status, 200);
  });

  test("booking clears your own hold", async () => {
    const showId = await findShow("Dublin");
    const jeena = client();
    await jeena.login("jeena@ticketflix.test");
    await jeena.post("/bookings/hold", { showId, date: tomorrow, seats: ["G1"] });
    assert.equal((await jeena.post("/bookings", { showId, date: tomorrow, seats: ["G1"] })).status, 201);
    const view = (await client().get(`/shows/${showId}?date=${tomorrow}`)).body;
    assert.ok(view.taken.includes("G1"));
    assert.ok(!view.held.includes("G1"));
  });
});

describe("check-in", () => {
  test("an owner admits today's ticket once, and only at their theatre", async () => {
    const pan = client();
    await pan.login("pan@ticketflix.test");
    const first = await pan.post("/owner/checkin", { code: "tf-demo6" });
    assert.equal(first.status, 200);
    assert.ok(first.body.booking.checkedInAt);

    const again = await pan.post("/owner/checkin", { code: "TF-DEMO6" });
    assert.equal(again.status, 409);
    assert.match(again.body.error, /already/);

    // Tomorrow's ticket isn't valid yet.
    assert.equal((await pan.post("/owner/checkin", { code: "TF-DEMO2" })).status, 409);

    // Another theatre's owner can't see it at all.
    const liffey = client();
    await liffey.login("liffey@ticketflix.test");
    assert.equal((await liffey.post("/owner/checkin", { code: "TF-DEMO6" })).status, 404);
    assert.equal((await liffey.post("/owner/checkin", { code: "hello" })).status, 400);
  });
});
