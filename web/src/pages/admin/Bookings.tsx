import { useQuery } from "@tanstack/react-query";
import { api, type Booking } from "../../api";
import { clock, longDate, money } from "../../lib";

export function BookingsAdmin() {
  const { data } = useQuery({ queryKey: ["admin", "bookings"], queryFn: () => api<{ bookings: Booking[] }>("/admin/bookings") });
  if (!data) return <p className="loading">Loading…</p>;
  if (!data.bookings.length) return <p className="empty">No bookings yet.</p>;
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th>Code</th>
            <th>Booked</th>
            <th>Customer</th>
            <th>Movie</th>
            <th>Theatre</th>
            <th>Show</th>
            <th>Seats</th>
            <th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {data.bookings.map((b) => (
            <tr key={b.ref} className={b.status === "cancelled" ? "dim" : ""}>
              <td className="mono">{b.ref}</td>
              <td className="mono small">{b.createdAt.slice(0, 16)}</td>
              <td>
                {b.customer?.name}
                <div className="mono small muted">{b.customer?.email}</div>
              </td>
              <td>{b.movie.title}</td>
              <td>{b.theatre.name}</td>
              <td className="mono small" style={{ whiteSpace: "nowrap" }}>
                {longDate(b.date)}, {clock(b.slot)}
              </td>
              <td className="mono small">{b.seats.join(" ")}</td>
              <td className="num">{b.status === "cancelled" ? "cancelled" : money(b.total, b.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
