import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, post, type Booking, type ShowDetail } from "../api";
import { Toast } from "../components/Layout";
import { clock, longDate, rupees, useMe } from "../lib";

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

  const q = useQuery({ queryKey: ["show", id, date], queryFn: () => api<ShowDetail>(`/shows/${id}?date=${date}`) });
  const data = q.data;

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
      const { taken } = JSON.parse((e as MessageEvent).data) as { taken: string[] };
      qc.setQueryData<ShowDetail>(["show", id, date], (old) => (old ? { ...old, taken } : old));
    });
    return () => es.close();
  }, [id, date, qc]);

  const taken = useMemo(() => new Set(data?.taken ?? []), [data?.taken]);

  // If someone grabs a seat we had picked, drop it and say so.
  useEffect(() => {
    const lost = picked.filter((s) => taken.has(s));
    if (!lost.length) return;
    setPicked((p) => p.filter((s) => !taken.has(s)));
    setFlash(lost);
    setToast(`${lost.join(", ")} just got booked by someone else.`);
    setReviewing(false);
  }, [taken, picked]);

  const book = useMutation({
    mutationFn: () => post<{ booking: Booking }>("/bookings", { showId: Number(id), date, seats: picked }),
    onSuccess: ({ booking }) => {
      sessionStorage.removeItem(pickKey);
      qc.invalidateQueries({ queryKey: ["bookings"] });
      navigate(`/tickets/${booking.ref}`, { state: { fresh: true } });
    },
    onError: () => qc.invalidateQueries({ queryKey: ["show", id, date] }),
  });

  if (q.isError) return <div className="wrap empty">{q.error.message}</div>;
  if (!data) return <div className="wrap loading">Loading the hall…</div>;

  const { layout, show, movie, theatre, pricing } = data;
  const tierOf = (row: string) => layout.tiers.find((t) => t.rows.includes(row))!;
  const subtotal = picked.reduce((sum, s) => sum + tierOf(s[0]!).price, 0);
  const isPlus = !!user?.plus;
  const discount = isPlus ? Math.round(subtotal * pricing.plusDiscount) : 0;
  const fee = isPlus ? 0 : pricing.feePerSeat * picked.length;
  const total = subtotal - discount + fee;

  function toggle(seat: string) {
    if (taken.has(seat)) return;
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
                      <span>{rupees(tier.price)}</span>
                    </div>
                  )}
                  <div className="seat-row">
                    <span className="row-name">{row}</span>
                    {seatNums.map((n) => {
                      const seat = `${row}${n}`;
                      const isTaken = taken.has(seat);
                      const on = picked.includes(seat);
                      return (
                        <Fragment key={seat}>
                          <button
                            className={`seat${on ? " on" : ""}${isTaken ? " taken" : ""}${flash.includes(seat) ? " flash" : ""}`}
                            disabled={isTaken || show.started}
                            aria-pressed={on}
                            aria-label={`Seat ${seat}, ${tier.label} ${rupees(tier.price)}${isTaken ? ", taken" : ""}`}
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
            <h3>Check and pay</h3>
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
                      <td>{rupees(n * t.price)}</td>
                    </tr>
                  ) : null;
                })}
                {discount > 0 && (
                  <tr>
                    <td>Plus discount</td>
                    <td>−{rupees(discount)}</td>
                  </tr>
                )}
                <tr>
                  <td>Convenience fee{isPlus && <span className="faint small"> (waived on Plus)</span>}</td>
                  <td>{rupees(fee)}</td>
                </tr>
                <tr className="sum">
                  <td>Total</td>
                  <td>{rupees(total)}</td>
                </tr>
              </tbody>
            </table>
            {book.isError && <div className="error-box" style={{ marginTop: 14 }}>{book.error.message}</div>}
            {!isPlus && user?.role === "customer" && (
              <p className="small muted" style={{ marginTop: 14 }}>
                On <Link to="/plus">Plus</Link> this would be {rupees(subtotal - Math.round(subtotal * pricing.plusDiscount))}.
              </p>
            )}
            <div className="row" style={{ marginTop: 18 }}>
              <button className="btn ghost" onClick={() => setReviewing(false)}>Back</button>
              <span className="spacer" />
              <button className="btn red" disabled={book.isPending} onClick={() => book.mutate()}>
                {book.isPending ? "Booking…" : `Pay ${rupees(total)}`}
              </button>
            </div>
            <p className="faint small" style={{ marginTop: 12 }}>Demo checkout. No money is taken.</p>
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
          <span className="total">{rupees(picked.length ? total : 0)}</span>
          {!user ? (
            <Link className="btn red" to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} aria-disabled={!picked.length}>
              Sign in to book
            </Link>
          ) : user.role !== "customer" ? (
            <span className="small muted">Use a customer account to book</span>
          ) : (
            <button
              className="btn red"
              disabled={!picked.length || show.started}
              onClick={() => {
                setReviewing(true);
                requestAnimationFrame(() => document.getElementById("review")?.scrollIntoView({ behavior: "smooth", block: "center" }));
              }}
            >
              Continue
            </button>
          )}
        </div>
      </div>
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
