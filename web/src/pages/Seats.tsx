import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, del, post, type Booking, type Hold, type ShowDetail } from "../api";
import { Toast } from "../components/Layout";
import { clock, longDate, money, useMe } from "../lib";

function storedPick(key: string): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "[]");
  } catch {
    return [];
  }
}

export function SeatsPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const date = params.get("date") ?? "";
  const { user } = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();

  const pickKey = `tf.pick.${id}.${date}`;
  const [picked, setPicked] = useState<string[]>(() => storedPick(pickKey));
  const [reviewing, setReviewing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [flash, setFlash] = useState<string[]>([]);
  const [hold, setHold] = useState<Hold | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const holdRef = useRef<Hold | null>(null);
  holdRef.current = hold;
  // Seats we've asked the server to hold but haven't heard back about. The live feed can announce
  // our own hold before the request returns, and those seats mustn't look like someone else's.
  const claimingRef = useRef<string[]>([]);

  const q = useQuery({ queryKey: ["show", id, date], queryFn: () => api<ShowDetail>(`/shows/${id}?date=${date}`) });
  const data = q.data;

  // Coming back to the page mid-checkout: pick up the hold where it was.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !data) return;
    resumed.current = true;
    if (data.hold && data.hold.expiresAt > Date.now()) {
      setHold(data.hold);
      setPicked(data.hold.seats);
      setReviewing(true);
    }
  }, [data]);

  // Countdown, and letting go of the hold when it runs out.
  useEffect(() => {
    if (!hold) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= hold.expiresAt) {
        setHold(null);
        setReviewing(false);
        setToast("Your 5 minutes ran out, so the seats were released. Pick them again to continue.");
      }
    }, 1000);
    return () => clearInterval(t);
  }, [hold]);

  // Leaving the page releases the hold so others can have the seats.
  useEffect(() => {
    return () => {
      const h = holdRef.current;
      if (h) fetch(`/api/bookings/hold?showId=${id}&date=${date}`, { method: "DELETE", keepalive: true }).catch(() => {});
    };
  }, [id, date]);

  useEffect(() => {
    try {
      sessionStorage.setItem(pickKey, JSON.stringify(picked));
    } catch {
      /* ignore */
    }
  }, [pickKey, picked]);

  // Live seat updates from other people booking the same show.
  useEffect(() => {
    if (!id || !date) return;
    const es = new EventSource(`/api/shows/${id}/live?date=${date}`);
    es.addEventListener("seats", (e) => {
      const { taken, held } = JSON.parse((e as MessageEvent).data) as { taken: string[]; held: string[] };
      // The broadcast includes our own hold; those seats are still ours.
      const mine = new Set([...(holdRef.current?.seats ?? []), ...claimingRef.current]);
      qc.setQueryData<ShowDetail>(["show", id, date], (old) => (old ? { ...old, taken, held: held.filter((s) => !mine.has(s)) } : old));
    });
    return () => es.close();
  }, [id, date, qc]);

  const taken = useMemo(() => new Set(data?.taken ?? []), [data?.taken]);
  const held = useMemo(() => new Set(data?.held ?? []), [data?.held]);

  const lock = useMutation({
    mutationFn: () => {
      claimingRef.current = picked;
      return post<{ hold: Hold }>("/bookings/hold", { showId: Number(id), date, seats: picked });
    },
    onSuccess: ({ hold }) => {
      const mine = new Set(hold.seats);
      qc.setQueryData<ShowDetail>(["show", id, date], (old) => (old ? { ...old, held: old.held.filter((s) => !mine.has(s)) } : old));
      holdRef.current = hold;
      setHold(hold);
      setNow(Date.now());
      setReviewing(true);
      requestAnimationFrame(() => document.getElementById("review")?.scrollIntoView({ behavior: "smooth", block: "center" }));
    },
    onError: (e) => {
      setToast(e.message);
      qc.invalidateQueries({ queryKey: ["show", id, date] });
    },
    onSettled: () => {
      claimingRef.current = [];
    },
  });

  // If someone grabs a seat we had picked (and haven't locked yet), drop it and say so.
  useEffect(() => {
    if (hold || lock.isPending) return;
    const lost = picked.filter((s) => taken.has(s) || held.has(s));
    if (!lost.length) return;
    setPicked((p) => p.filter((s) => !lost.includes(s)));
    setFlash(lost);
    setToast(`${lost.join(", ")} ${lost.some((s) => taken.has(s)) ? "just got booked" : "is being booked"} by someone else.`);
  }, [taken, held, picked, hold, lock.isPending]);

  async function release() {
    setReviewing(false);
    if (!hold) return;
    setHold(null);
    await del(`/bookings/hold?showId=${id}&date=${date}`).catch(() => {});
  }

  const book = useMutation({
    mutationFn: () => post<{ booking: Booking }>("/bookings", { showId: Number(id), date, seats: picked }),
    onSuccess: ({ booking }) => {
      holdRef.current = null;
      setHold(null);
      sessionStorage.removeItem(pickKey);
      qc.invalidateQueries({ queryKey: ["bookings"] });
      navigate(`/tickets/${booking.ref}`, { state: { fresh: true } });
    },
    onError: () => qc.invalidateQueries({ queryKey: ["show", id, date] }),
  });

  if (q.isError) return <div className="wrap empty">{q.error.message}</div>;
  if (!data) return <div className="wrap loading">Loading the hall…</div>;

  const { layout, show, movie, theatre, pricing, currency } = data;
  const fmt = (n: number) => money(n, currency);
  const tierOf = (row: string) => layout.tiers.find((t) => t.rows.includes(row))!;
  const subtotal = picked.reduce((sum, s) => sum + tierOf(s[0]!).price, 0);
  const isPlus = !!user?.plus;
  const discount = isPlus ? Math.round(subtotal * pricing.plusDiscount) : 0;
  const fee = isPlus ? 0 : pricing.feePerSeat * picked.length;
  const total = subtotal - discount + fee;

  const secondsLeft = hold ? Math.max(0, Math.ceil((hold.expiresAt - now) / 1000)) : 0;
  const countdown = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;

  function toggle(seat: string) {
    if (taken.has(seat) || held.has(seat) || reviewing) return;
    setPicked((p) => {
      if (p.includes(seat)) return p.filter((s) => s !== seat);
      if (p.length >= layout.maxSeats) {
        setToast(`You can book up to ${layout.maxSeats} seats at a time.`);
        return p;
      }
      return [...p, seat].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    });
  }

  // Back rows (gold) at the top, screen at the bottom.
  const rows = [...layout.rows].reverse();
  const seatNums = Array.from({ length: layout.seatsPerRow }, (_, i) => i + 1);

  return (
    <>
      <div className="wrap">
        <div className="seat-head">
          <div>
            <p className="eyebrow">
              <Link to={`/movies/${movie.id}?date=${show.date}`}>← {movie.title}</Link>
            </p>
            <h2 style={{ marginTop: 6 }}>
              {theatre.name} · Screen {show.screen}
            </h2>
            <p className="mono small muted" style={{ marginTop: 6 }}>
              {longDate(show.date)} · {clock(show.slot)} ({show.label}) · {movie.certificate}
            </p>
          </div>
          <span className="spacer" />
          <div className="legend">
            <span><i style={{ border: "1px solid var(--ink-3)" }} />Free</span>
            <span><i style={{ background: "var(--red)" }} />Yours</span>
            <span><i className="held" />On hold</span>
            <span><i className="taken" />Taken</span>
          </div>
        </div>

        {show.started && <div className="error-box" style={{ marginBottom: 20 }}>This show has already started. Bookings are closed.</div>}

        <div className="hall">
          <div className="hall-inner">
            {rows.map((row, i) => {
              const tier = tierOf(row);
              const firstOfTier = i === 0 || tierOf(rows[i - 1]!).id !== tier.id;
              return (
                <Fragment key={row}>
                  {firstOfTier && (
                    <div className="tier-label">
                      <span>{tier.label.toUpperCase()}</span>
                      <span>{fmt(tier.price)}</span>
                    </div>
                  )}
                  <div className="seat-row">
                    <span className="row-name">{row}</span>
                    {seatNums.map((n) => {
                      const seat = `${row}${n}`;
                      const isTaken = taken.has(seat);
                      const isHeld = !isTaken && held.has(seat);
                      const on = picked.includes(seat);
                      return (
                        <Fragment key={seat}>
                          <button
                            className={`seat${on ? " on" : ""}${isTaken ? " taken" : ""}${isHeld ? " held" : ""}${flash.includes(seat) ? " flash" : ""}`}
                            disabled={isTaken || isHeld || show.started || (reviewing && !on)}
                            aria-pressed={on}
                            aria-label={`Seat ${seat}, ${tier.label} ${fmt(tier.price)}${isTaken ? ", taken" : isHeld ? ", being booked" : ""}`}
                            onClick={() => toggle(seat)}
                          >
                            {n}
                          </button>
                          {layout.aislesAfter.includes(n) && <span className="aisle" />}
                        </Fragment>
                      );
                    })}
                    <span className="row-name">{row}</span>
                  </div>
                </Fragment>
              );
            })}
            <div className="screen" />
            <p>SCREEN</p>
          </div>
        </div>

        {reviewing && picked.length > 0 && (
          <div className="sheet" id="review" style={{ margin: "8px auto 24px" }}>
            <div className="row" style={{ alignItems: "baseline" }}>
              <h3>Check and pay</h3>
              <span className="spacer" />
              {hold && (
                <span className={`hold-timer mono${secondsLeft <= 60 ? " red" : ""}`} role="timer" aria-label={`Seats held for ${countdown}`}>
                  Held {countdown}
                </span>
              )}
            </div>
            <p className="small muted" style={{ marginTop: 4 }}>
              {movie.title} · {longDate(show.date)}, {clock(show.slot)} · {theatre.name}
            </p>
            <table className="lines" style={{ marginTop: 14 }}>
              <tbody>
                {layout.tiers.map((t) => {
                  const n = picked.filter((s) => t.rows.includes(s[0]!)).length;
                  return n ? (
                    <tr key={t.id}>
                      <td>
                        {t.label} × {n}
                      </td>
                      <td>{fmt(n * t.price)}</td>
                    </tr>
                  ) : null;
                })}
                {discount > 0 && (
                  <tr>
                    <td>Plus discount</td>
                    <td>−{fmt(discount)}</td>
                  </tr>
                )}
                <tr>
                  <td>Convenience fee{isPlus && <span className="faint small"> (waived on Plus)</span>}</td>
                  <td>{fmt(fee)}</td>
                </tr>
                <tr className="sum">
                  <td>Total</td>
                  <td>{fmt(total)}</td>
                </tr>
              </tbody>
            </table>
            {book.isError && <div className="error-box" style={{ marginTop: 14 }}>{book.error.message}</div>}
            {!isPlus && user?.role === "customer" && (
              <p className="small muted" style={{ marginTop: 14 }}>
                On <Link to="/plus">Plus</Link> this would be {fmt(subtotal - Math.round(subtotal * pricing.plusDiscount))}.
              </p>
            )}
            <div className="row" style={{ marginTop: 18 }}>
              <button className="btn ghost" onClick={release}>Change seats</button>
              <span className="spacer" />
              <button className="btn red" disabled={book.isPending} onClick={() => book.mutate()}>
                {book.isPending ? "Booking…" : `Pay ${fmt(total)}`}
              </button>
            </div>
            <p className="faint small" style={{ marginTop: 12 }}>
              Your seats are reserved for 5 minutes while you pay. Demo checkout, no money is taken.
            </p>
          </div>
        )}
      </div>

      <div className="checkout-bar">
        <div className="wrap">
          <div>
            <div className="picked">{picked.length ? picked.join(" ") : <span className="faint">Tap seats to pick them</span>}</div>
            <div className="small muted">
              {picked.length} of {layout.maxSeats} max
            </div>
          </div>
          <span className="spacer" />
          <span className="total">{fmt(picked.length ? total : 0)}</span>
          {!user ? (
            <Link className="btn red" to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} aria-disabled={!picked.length}>
              Sign in to book
            </Link>
          ) : user.role !== "customer" ? (
            <span className="small muted">Use a customer account to book</span>
          ) : (
            <button
              className="btn red"
              disabled={!picked.length || show.started || lock.isPending || reviewing}
              onClick={() => lock.mutate()}
            >
              {reviewing ? `Held ${countdown}` : lock.isPending ? "Holding…" : "Continue"}
            </button>
          )}
        </div>
      </div>
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
