import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type Movie } from "../api";
import { CityGrid } from "../components/CityDialog";
import { Poster } from "../components/Poster";
import { parseDay, runtime, setCity, useCity } from "../lib";

export function Home() {
  const city = useCity();
  const { data, isPending } = useQuery({
    queryKey: ["movies", city],
    queryFn: () => api<{ nowShowing: Movie[]; comingSoon: Movie[] }>(`/movies?city=${encodeURIComponent(city)}`),
    enabled: !!city,
  });

  if (!city) {
    return (
      <div className="wrap city-picker">
        <p className="eyebrow">Step one</p>
        <h1 style={{ marginTop: 8 }}>Which town are you in?</h1>
        <p className="muted" style={{ marginTop: 12 }}>
          We'll show what's playing near you. You can change this any time from the top bar.
        </p>
        <CityGrid />
      </div>
    );
  }

  return (
    <div className="wrap">
      <div className="home-head">
        <div>
          <p className="eyebrow">Now showing</p>
          <h1 style={{ marginTop: 6 }}>
            In <span>{city}</span>
          </h1>
        </div>
      </div>

      {isPending ? (
        <p className="loading">Loading the listings…</p>
      ) : data?.nowShowing.length ? (
        <div className="posters">
          {data.nowShowing.map((m) => (
            <Link key={m.id} to={`/movies/${m.id}`} className="poster-card">
              <Poster src={m.poster} title={m.title} />
              <h3>{m.title}</h3>
              <p className="meta">
                {m.certificate} · {m.language} · {runtime(m.runtime)}
              </p>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty">
          <p>Nothing is scheduled in {city} right now.</p>
          <button className="btn ghost" style={{ marginTop: 12 }} onClick={() => setCity("")}>
            Try another town
          </button>
        </div>
      )}

      {!!data?.comingSoon.length && (
        <section style={{ marginTop: 72 }}>
          <div className="row" style={{ marginBottom: 14, alignItems: "baseline" }}>
            <h2>Coming soon</h2>
            <span className="faint small">Everywhere, dates may shift</span>
          </div>
          <ul className="soon-list">
            {data.comingSoon.map((m) => (
              <li key={m.id}>
                <span className="when">
                  {m.releaseDate ? parseDay(m.releaseDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "TBA"}
                </span>
                <b>{m.title}</b>
                <span className="faint small mono">{[m.language, m.genre].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
