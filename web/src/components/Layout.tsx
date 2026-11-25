import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api, post, type Notice, type Role } from "../api";
import { useCity, useMe, useSetMe } from "../lib";
import { CityDialog } from "./CityDialog";

export function Layout() {
  const { user } = useMe();
  const setMe = useSetMe();
  const navigate = useNavigate();
  const city = useCity();
  const [pickCity, setPickCity] = useState(false);

  async function signOut() {
    await post("/auth/logout");
    setMe(null);
    navigate("/");
  }

  return (
    <>
      <header className="masthead">
        <div className="wrap">
          <Link to="/" className="wordmark" aria-label="Ticketflix home">
            Ticket<span>flix</span>
          </Link>
          {(!user || user.role === "customer") && (
            <button className="city-btn" onClick={() => setPickCity(true)}>
              {city || "Choose city"} ▾
            </button>
          )}
          <nav className="nav">
            <NavLink to="/" end>Movies</NavLink>
            {user?.role === "customer" && <NavLink to="/tickets">My tickets</NavLink>}
            {user?.role !== "owner" && user?.role !== "admin" && <NavLink to="/plus">Plus</NavLink>}
            {user?.role === "owner" && <NavLink to="/theatre">My theatre</NavLink>}
            {user?.role === "admin" && <NavLink to="/admin">Admin</NavLink>}
            {user ? (
              <>
                <NavLink to="/account">
                  {user.name.split(" ")[0]}
                  {user.plus && <span className="tag plus" style={{ marginLeft: 6 }}>Plus</span>}
                </NavLink>
                <button className="btn link" onClick={signOut}>Sign out</button>
              </>
            ) : (
              <NavLink to="/login">Sign in</NavLink>
            )}
          </nav>
        </div>
      </header>
      <NoticeBar />
      <main>
        <Outlet />
      </main>
      <footer className="foot">
        <div className="wrap row">
          <span>Ticketflix · box office for small-town screens</span>
          <span className="spacer" />
          <span className="mono">Payments are simulated in this demo</span>
        </div>
      </footer>
      {pickCity && <CityDialog onClose={() => setPickCity(false)} />}
      <ScrollRestoration />
    </>
  );
}

function NoticeBar() {
  const { user } = useMe();
  const { data } = useQuery({ queryKey: ["notices", user?.id ?? 0], queryFn: () => api<{ notices: Notice[] }>("/notices") });
  const [hidden, setHidden] = useState<number | null>(() => {
    try {
      return Number(localStorage.getItem("tf.noticeHidden")) || null;
    } catch {
      return null;
    }
  });
  const latest = data?.notices[0];
  if (!latest || hidden === latest.id) return null;
  return (
    <div className="notice-bar">
      <div className="wrap">
        <b>Notice</b>
        <span>
          <strong>{latest.title}.</strong> {latest.body}
        </span>
        <button
          aria-label="Dismiss notice"
          onClick={() => {
            setHidden(latest.id);
            try {
              localStorage.setItem("tf.noticeHidden", String(latest.id));
            } catch {
              /* ignore */
            }
          }}
        >
          ✕
        </button>
      </div>
    </div>
  );
}

/** Gate a set of routes behind sign-in (and optionally a role). */
export function RequireRole({ role }: { role?: Role }) {
  const { user, loading } = useMe();
  const location = useLocation();
  if (loading) return <div className="wrap loading">Loading…</div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when the message changes
  }, [message]);
  if (!message) return null;
  return (
    <div className="toast" role="status">
      {message}
    </div>
  );
}
