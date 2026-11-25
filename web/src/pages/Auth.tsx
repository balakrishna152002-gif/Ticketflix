import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { post, type User } from "../api";
import { useMe, useSetMe } from "../lib";

/** Once signed in, the page re-renders and this sends the user on to ?next= or their home screen. */
function AfterAuth({ user }: { user: User }) {
  const [params] = useSearchParams();
  const next = params.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  const home = user.role === "admin" ? "/admin" : user.role === "owner" ? "/theatre" : "/";
  return <Navigate to={safeNext ?? home} replace />;
}

function useAfterAuth() {
  const setMe = useSetMe();
  return (user: User) => setMe(user);
}

const DEMO = [
  { label: "Customer with Plus", email: "arjun@ticketflix.test" },
  { label: "Customer", email: "jeena@ticketflix.test" },
  { label: "Theatre owner", email: "pan@ticketflix.test" },
  { label: "Admin", email: "admin@ticketflix.test" },
];

export function LoginPage() {
  const { user } = useMe();
  const done = useAfterAuth();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <AfterAuth user={user} />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { user } = await post<{ user: User }>("/auth/login", { email, password });
      done(user);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const signupLink = `/signup${params.get("next") ? `?next=${encodeURIComponent(params.get("next")!)}` : ""}`;

  return (
    <div className="wrap auth">
      <h1>Sign in</h1>
      <form className="stack" style={{ marginTop: 24 }} onSubmit={submit}>
        <label className="field">
          <span>Email</span>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>Password</span>
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <div className="error-box">{error}</div>}
        <button className="btn red wide" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="small muted">
          New here? <Link to={signupLink}>Make an account</Link>
        </p>
      </form>

      <div className="demo-accounts">
        <p className="eyebrow" style={{ marginBottom: 6 }}>Demo accounts · password "ticketflix"</p>
        {DEMO.map((d) => (
          <button
            key={d.email}
            type="button"
            onClick={() => {
              setEmail(d.email);
              setPassword("ticketflix");
            }}
          >
            <span>{d.label}</span>
            <span className="mono">{d.email}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function SignupPage() {
  const { user } = useMe();
  const done = useAfterAuth();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <AfterAuth user={user} />;

  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { user } = await post<{ user: User }>("/auth/signup", form);
      done(user);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="wrap auth">
      <h1>Make an account</h1>
      <p className="muted" style={{ marginTop: 8 }}>Takes a few seconds. We only need these to send your tickets.</p>
      <form className="stack" style={{ marginTop: 24 }} onSubmit={submit}>
        <label className="field">
          <span>Name</span>
          <input className="input" autoComplete="name" required value={form.name} onChange={set("name")} />
        </label>
        <label className="field">
          <span>Email</span>
          <input className="input" type="email" autoComplete="email" required value={form.email} onChange={set("email")} />
        </label>
        <label className="field">
          <span>Phone <span className="faint">(optional)</span></span>
          <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} />
        </label>
        <label className="field">
          <span>Password</span>
          <input className="input" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set("password")} />
          <small>At least 8 characters.</small>
        </label>
        {error && <div className="error-box">{error}</div>}
        <button className="btn red wide" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
        <p className="small muted">
          Already registered? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
