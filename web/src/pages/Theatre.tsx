import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, del, put, type Booking, type Currency, type Movie } from "../api";
import { CheckIn } from "../components/CheckIn";
import { Toast } from "../components/Layout";
import { clock, localTime, longDate, money, useMeta } from "../lib";

interface OwnerData {
  theatre: { id: number; name: string; city: string; area: string; screens: number; currency: Currency };
  shows: { id: number; screen: number; slot: string; label: string; movie: { id: number; title: string }; todayBooked: number }[];
  movies: Movie[];
  totals: { bookings: number; revenue: number };
}

export function TheatrePage() {
  const meta = useMeta();
  const qc = useQueryClient();
  const [toast, setToast] = useState<string | null>(null);
  const [tab, setTab] = useState<"checkin" | "schedule" | "bookings">("checkin");

  const q = useQuery({ queryKey: ["owner"], queryFn: () => api<OwnerData>("/owner/theatre") });
  const bookingsQ = useQuery({ queryKey: ["owner-bookings"], queryFn: () => api<{ bookings: Booking[] }>("/owner/bookings"), enabled: tab === "bookings" });

  const change = useMutation({
    mutationFn: (v: { screen: number; slot: string; movieId: string; showId?: number }) =>
      v.movieId ? put("/owner/shows", { screen: v.screen, slot: v.slot, movieId: Number(v.movieId) }) : del(`/owner/shows/${v.showId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["owner"] });
      setToast("Schedule updated.");
    },
    onError: (e) => setToast(e.message),
  });

  if (q.isError) return <div className="wrap empty">{q.error.message}</div>;
  if (!q.data || !meta) return <div className="wrap loading">Loading…</div>;
  const { theatre, shows, movies, totals } = q.data;
  const screens = Array.from({ length: theatre.screens }, (_, i) => i + 1);

  return (
    <div className="wrap">
      <p className="eyebrow">Your theatre</p>
      <h1 style={{ marginTop: 6 }}>{theatre.name}</h1>
      <p className="muted" style={{ marginTop: 6 }}>
        {theatre.area}, {theatre.city} · {theatre.screens} screens
      </p>

      <div className="stats" style={{ marginTop: 28 }}>
        <div className="stat"><b>{shows.length}</b><span>shows a day</span></div>
        <div className="stat"><b>{shows.reduce((n, s) => n + s.todayBooked, 0)}</b><span>seats sold for today</span></div>
        <div className="stat"><b>{totals.bookings}</b><span>bookings, all time</span></div>
        <div className="stat"><b>{money(totals.revenue, theatre.currency)}</b><span>ticket revenue</span></div>
      </div>

      <nav className="tabs">
        <a href="#checkin" className={tab === "checkin" ? "active" : ""} onClick={(e) => { e.preventDefault(); setTab("checkin"); }}>Check in</a>
        <a href="#schedule" className={tab === "schedule" ? "active" : ""} onClick={(e) => { e.preventDefault(); setTab("schedule"); }}>Daily schedule</a>
        <a href="#bookings" className={tab === "bookings" ? "active" : ""} onClick={(e) => { e.preventDefault(); setTab("bookings"); }}>Bookings</a>
      </nav>

      {tab === "checkin" ? (
        <CheckIn />
      ) : tab === "schedule" ? (
        <>
          <p className="muted small" style={{ marginBottom: 16, maxWidth: "62ch" }}>
            Pick what plays in each slot. The schedule repeats every day. Slots with upcoming bookings can't be changed until those shows are done.
          </p>
          <div className="table-wrap">
            <table className="schedule">
              <thead>
                <tr>
                  <th />
                  {meta.slots.map((s) => (
                    <th key={s.id}>
                      {clock(s.id)}
                      <div className="faint">{s.label}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {screens.map((screen) => (
                  <tr key={screen}>
                    <th>Screen {screen}</th>
                    {meta.slots.map((slot) => {
                      const show = shows.find((s) => s.screen === screen && s.slot === slot.id);
                      return (
                        <td key={slot.id}>
                          <select
                            className="input"
                            aria-label={`Screen ${screen}, ${slot.label}`}
                            value={show?.movie.id ?? ""}
                            disabled={change.isPending}
                            onChange={(e) => change.mutate({ screen, slot: slot.id, movieId: e.target.value, showId: show?.id })}
                          >
                            <option value="">Dark</option>
                            {movies.map((m) => (
                              <option key={m.id} value={m.id}>{m.title}</option>
                            ))}
                          </select>
                          {show && <div className="booked">{show.todayBooked} sold today</div>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : bookingsQ.isPending ? (
        <p className="loading">Loading bookings…</p>
      ) : !bookingsQ.data?.bookings.length ? (
        <p className="empty">No bookings yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Code</th>
                <th>Show</th>
                <th>Movie</th>
                <th>Seats</th>
                <th>Customer</th>
                <th>In</th>
                <th className="num">Paid</th>
              </tr>
            </thead>
            <tbody>
              {bookingsQ.data.bookings.map((b) => (
                <tr key={b.ref} className={b.status === "cancelled" ? "dim" : ""}>
                  <td className="mono">{b.ref}</td>
                  <td className="mono" style={{ whiteSpace: "nowrap" }}>
                    {longDate(b.date)} {clock(b.slot)} · S{b.screen}
                  </td>
                  <td>{b.movie.title}</td>
                  <td className="mono">{b.seats.join(" ")}</td>
                  <td>{b.customer?.name}</td>
                  <td className="mono small">{b.checkedInAt ? localTime(b.checkedInAt) : "—"}</td>
                  <td className="num">{b.status === "cancelled" ? "cancelled" : money(b.total, b.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
