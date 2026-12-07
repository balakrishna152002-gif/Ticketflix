import { useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, post, type Booking } from "../api";
import { QrCode } from "../components/QrCode";
import { clock, localTime, longDate, money } from "../lib";

export function TicketPage() {
  const { ref } = useParams();
  const location = useLocation();
  const fresh = (location.state as { fresh?: boolean } | null)?.fresh;
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  const q = useQuery({ queryKey: ["bookings", ref], queryFn: () => api<{ booking: Booking }>(`/bookings/${ref}`) });
  const cancel = useMutation({
    mutationFn: () => post<{ booking: Booking }>(`/bookings/${ref}/cancel`),
    onSuccess: (data) => {
      qc.setQueryData(["bookings", ref], data);
      qc.invalidateQueries({ queryKey: ["bookings"], exact: true });
      setConfirming(false);
    },
  });

  if (q.isError) return <div className="wrap empty">{q.error.message}</div>;
  if (!q.data) return <div className="wrap loading">Loading ticket…</div>;
  const b = q.data.booking;
  const cancelled = b.status === "cancelled";

  return (
    <div className="wrap">
      <p className="eyebrow" style={{ marginBottom: 10 }}>
        <Link to="/tickets">← All tickets</Link>
      </p>
      {fresh && !cancelled && (
        <div className="ok-box" style={{ marginBottom: 24, maxWidth: 760 }}>
          You're booked. Show this screen (or just the code) at the counter.
        </div>
      )}

      <article className={`ticket${cancelled ? " cancelled" : ""}`}>
        {cancelled && <span className="stamp">CANCELLED</span>}
        {b.checkedInAt && <span className="stamp ok">ADMITTED {localTime(b.checkedInAt)}</span>}
        <div className="main">
          <div>
            <p className="eyebrow">{b.theatre.name}{b.theatre.city && ` · ${b.theatre.city}`}</p>
            <h2 style={{ marginTop: 6 }}>{b.movie.title}</h2>
          </div>
          <dl className="kv" style={{ margin: 0 }}>
            <div>
              <dt>Date</dt>
              <dd>{longDate(b.date)}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{clock(b.slot)}</dd>
            </div>
            <div>
              <dt>Screen</dt>
              <dd>{b.screen}</dd>
            </div>
            <div>
              <dt>Seats</dt>
              <dd>{b.seats.join(", ")}</dd>
            </div>
          </dl>
          <table className="lines" style={{ maxWidth: 320 }}>
            <tbody>
              <tr>
                <td>Tickets</td>
                <td>{money(b.subtotal, b.currency)}</td>
              </tr>
              {b.discount > 0 && (
                <tr>
                  <td>Plus discount</td>
                  <td>−{money(b.discount, b.currency)}</td>
                </tr>
              )}
              <tr>
                <td>Fee</td>
                <td>{money(b.fee, b.currency)}</td>
              </tr>
              <tr className="sum">
                <td>{cancelled ? "Refunded" : "Paid"}</td>
                <td>{money(b.total, b.currency)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="stub">
          <div>
            <p className="eyebrow">Booking code</p>
            <p className="ref" style={{ marginTop: 4 }}>{b.ref}</p>
          </div>
          {cancelled ? <div className="qr-void" aria-hidden /> : <QrCode value={b.ref} label={`QR code for booking ${b.ref}`} />}
          <p className="mono small faint">
            {b.seats.length} {b.seats.length === 1 ? "seat" : "seats"} · {b.slotLabel}
          </p>
        </div>
      </article>

      <div style={{ marginTop: 28, maxWidth: 760 }}>
        {b.cancellable &&
          (confirming ? (
            <div className="row">
              <span>Cancel and refund {money(b.total, b.currency)}? The seats go back on sale.</span>
              <button className="btn danger small" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
                Yes, cancel
              </button>
              <button className="btn link" onClick={() => setConfirming(false)}>Keep it</button>
            </div>
          ) : (
            <button className="btn ghost" onClick={() => setConfirming(true)}>Cancel booking</button>
          ))}
        {!b.cancellable && !cancelled && !b.past && <p className="small muted">Cancellations close 2 hours before the show.</p>}
        {cancel.isError && <div className="error-box" style={{ marginTop: 12 }}>{cancel.error.message}</div>}
      </div>
    </div>
  );
}
