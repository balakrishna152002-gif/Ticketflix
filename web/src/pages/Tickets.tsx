import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type Booking } from "../api";
import { Poster } from "../components/Poster";
import { clock, longDate, money } from "../lib";

export function TicketsPage() {
  const { data, isPending } = useQuery({ queryKey: ["bookings"], queryFn: () => api<{ bookings: Booking[] }>("/bookings") });
  if (isPending) return <div className="wrap loading">Loading…</div>;

  const all = data?.bookings ?? [];
  const upcoming = all.filter((b) => !b.past && b.status === "confirmed").reverse();
  const rest = all.filter((b) => b.past || b.status !== "confirmed");

  return (
    <div className="wrap">
      <h1>Your tickets</h1>
      {!all.length && (
        <div className="empty">
          <p>No bookings yet.</p>
          <Link to="/" className="btn" style={{ marginTop: 14 }}>Find a movie</Link>
        </div>
      )}
      {!!upcoming.length && <List title="Coming up" items={upcoming} />}
      {!!rest.length && <List title="Past and cancelled" items={rest} dim />}
    </div>
  );
}

function List({ title, items, dim }: { title: string; items: Booking[]; dim?: boolean }) {
  return (
    <section style={{ marginTop: 36 }}>
      <p className="eyebrow" style={{ marginBottom: 10 }}>{title}</p>
      <div className="booking-list">
        {items.map((b) => (
          <Link key={b.ref} to={`/tickets/${b.ref}`} className="booking-item" style={dim ? { opacity: 0.7 } : undefined}>
            <Poster src={b.movie.poster} title={b.movie.title} />
            <div>
              <h3>{b.movie.title}</h3>
              <p className="mono small muted" style={{ marginTop: 4 }}>
                {longDate(b.date)} · {clock(b.slot)} · {b.theatre.name} · {b.seats.join(" ")}
              </p>
            </div>
            <div style={{ textAlign: "right" }}>
              {b.status === "cancelled" ? <span className="tag">Cancelled</span> : <span className="mono">{money(b.total, b.currency)}</span>}
              <p className="mono small faint" style={{ marginTop: 4 }}>{b.ref}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
