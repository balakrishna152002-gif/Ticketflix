import { useQuery } from "@tanstack/react-query";
import { api, type Amount } from "../../api";
import { moneyList } from "../../lib";

interface Stats {
  revenue: Amount[];
  bookings: number;
  seatsToday: number;
  customers: number;
  plusMembers: number;
  theatres: number;
  topMovies: { title: string; seats: number }[];
}

export function Overview() {
  const { data } = useQuery({ queryKey: ["admin", "stats"], queryFn: () => api<Stats>("/admin/stats") });
  if (!data) return <p className="loading">Loading…</p>;
  const max = Math.max(1, ...data.topMovies.map((m) => m.seats));
  return (
    <>
      <div className="stats">
        <div className="stat"><b>{moneyList(data.revenue)}</b><span>Gross, confirmed bookings</span></div>
        <div className="stat"><b>{data.bookings}</b><span>Bookings</span></div>
        <div className="stat"><b>{data.seatsToday}</b><span>Seats sold for today</span></div>
        <div className="stat"><b>{data.customers}</b><span>Customers</span></div>
        <div className="stat"><b>{data.plusMembers}</b><span>On Plus</span></div>
        <div className="stat"><b>{data.theatres}</b><span>Theatres</span></div>
      </div>
      <section style={{ marginTop: 40, maxWidth: 560 }}>
        <h3>Seats sold by movie</h3>
        {data.topMovies.length ? (
          <ul className="bar-list" style={{ marginTop: 12 }}>
            {data.topMovies.map((m) => (
              <li key={m.title}>
                <span>{m.title}</span>
                <span className="mono" style={{ textAlign: "right" }}>{m.seats}</span>
                <span className="bar"><i style={{ width: `${(m.seats / max) * 100}%` }} /></span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Nothing sold yet.</p>
        )}
      </section>
    </>
  );
}
