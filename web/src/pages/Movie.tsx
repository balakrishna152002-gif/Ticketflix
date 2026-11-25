import type { CSSProperties } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type Movie, type TheatreShows } from "../api";
import { Poster } from "../components/Poster";
import { addDays, clock, friendlyDay, longDate, parseDay, runtime, useCity, useMe, useMeta } from "../lib";

export function MoviePage() {
  const { id } = useParams();
  const city = useCity();
  const meta = useMeta();
  const { user } = useMe();
  const [params, setParams] = useSearchParams();

  const movieQ = useQuery({ queryKey: ["movie", id], queryFn: () => api<{ movie: Movie }>(`/movies/${id}`) });
  const today = meta?.today;
  const date = params.get("date") ?? today;
  const showQ = useQuery({
    queryKey: ["showtimes", id, city, date],
    queryFn: () => api<{ theatres: TheatreShows[] }>(`/movies/${id}/showtimes?city=${encodeURIComponent(city)}&date=${date}`),
    enabled: !!date && movieQ.data?.movie.status === "now",
  });

  if (movieQ.isError) return <div className="wrap empty">{movieQ.error.message}</div>;
  if (!movieQ.data || !meta || !today) return <div className="wrap loading">Loading…</div>;
  const m = movieQ.data.movie;

  const regular = meta.bookingWindow.regular;
  const days = Array.from({ length: meta.bookingWindow.plus }, (_, i) => addDays(today, i));

  return (
    <div className="wrap">
      <div className="movie-top">
        <Poster src={m.poster} title={m.title} />
        <div className="stack" style={{ "--gap": "14px" } as CSSProperties}>
          <p className="eyebrow">{m.genre || "Feature"}</p>
          <h1>{m.title}</h1>
          <div className="facts">
            <span className="tag">{m.certificate}</span>
            {m.language && <span>{m.language}</span>}
            {m.runtime > 0 && <span>{runtime(m.runtime)}</span>}
            {m.status === "soon" && m.releaseDate && <span>Opens {longDate(m.releaseDate)}</span>}
          </div>
          {m.synopsis && <p style={{ maxWidth: "58ch", fontSize: 17 }}>{m.synopsis}</p>}
        </div>
      </div>

      {m.status === "soon" ? (
        <p className="empty">Bookings open closer to release.</p>
      ) : (
        <section style={{ marginTop: 48 }}>
          <div className="row" style={{ alignItems: "baseline", marginBottom: 14 }}>
            <h2>Showtimes{city && ` in ${city}`}</h2>
          </div>

          <div className="dates" role="tablist" aria-label="Pick a date">
            {days.map((d, i) => {
              const locked = i >= regular && !user?.plus;
              return (
                <button
                  key={d}
                  role="tab"
                  aria-selected={d === date}
                  className={`date-btn${d === date ? " on" : ""}${locked ? " locked" : ""}`}
                  onClick={() => setParams({ date: d }, { replace: true })}
                  title={locked ? "Plus members can book this far ahead" : undefined}
                >
                  <small>{locked ? "Plus" : friendlyDay(d, today)}</small>
                  <b>{parseDay(d).getDate()}</b>
                </button>
              );
            })}
          </div>

          {date && days.indexOf(date) >= regular && !user?.plus ? (
            <div className="empty">
              <p>Booking for {longDate(date)} opens to everyone on {longDate(addDays(date, -regular + 1))}.</p>
              <p style={{ marginTop: 8 }}>
                <Link to="/plus" className="red">Plus members</Link> can book up to {meta.bookingWindow.plus} days ahead.
              </p>
            </div>
          ) : showQ.isPending ? (
            <p className="loading">Checking theatres…</p>
          ) : !showQ.data?.theatres.length ? (
            <p className="empty">No shows for this date{city && ` in ${city}`}. Try another day.</p>
          ) : (
            <div className="theatre-list" style={{ marginTop: 20 }}>
              {showQ.data.theatres.map((t) => (
                <div className="theatre-row" key={t.id}>
                  <div>
                    <h3>{t.name}</h3>
                    <p className="small muted">
                      {t.area}
                      {t.area && ", "}
                      {t.city}
                    </p>
                  </div>
                  <div className="showtimes">
                    {t.shows.map((s) => {
                      const full = s.seatsLeft === 0;
                      const busy = s.seatsLeft / s.capacity < 0.25;
                      const cls = s.started || full ? "off" : busy ? "busy" : "";
                      return (
                        <Link key={s.id} to={`/shows/${s.id}?date=${date}`} className={`showtime ${cls}`} aria-disabled={s.started || full}>
                          <b>{clock(s.slot)}</b>
                          <small>
                            {s.started ? "Started" : full ? "Sold out" : busy ? `${s.seatsLeft} left` : `Screen ${s.screen}`}
                          </small>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
