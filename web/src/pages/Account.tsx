import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api, post, type User } from "../api";
import { longDate, useMe, useSetMe } from "../lib";

export function AccountPage() {
  const { user } = useMe();
  const setMe = useSetMe();
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!user) return null;

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await api<{ user: User }>("/auth/me", { method: "PATCH", json: { name, phone } });
      setMe(res.user);
      setMsg({ ok: true, text: "Saved." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    try {
      await post("/auth/password", pw);
      setPw({ current: "", next: "" });
      setPwMsg({ ok: true, text: "Password changed." });
    } catch (err) {
      setPwMsg({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <div className="wrap" style={{ maxWidth: 720 }}>
      <p className="eyebrow">{user.role === "customer" ? "Account" : user.role === "owner" ? "Theatre owner" : "Administrator"}</p>
      <h1 style={{ marginTop: 6 }}>{user.name}</h1>
      <p className="mono small muted" style={{ marginTop: 6 }}>{user.email}</p>
      {user.role === "customer" && (
        <p style={{ marginTop: 12 }}>
          {user.plus ? (
            <>
              <span className="tag plus">Plus</span> <span className="small muted">until {user.plusUntil && longDate(user.plusUntil)}</span>
            </>
          ) : (
            <Link to="/plus" className="small">You're not on Plus. See what it gets you →</Link>
          )}
        </p>
      )}

      <div className="grid-2" style={{ marginTop: 36, alignItems: "start" }}>
        <form className="panel stack" onSubmit={saveProfile}>
          <h3>Details</h3>
          <label className="field">
            <span>Name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          </label>
          <label className="field">
            <span>Phone</span>
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          {msg && <div className={msg.ok ? "ok-box" : "error-box"}>{msg.text}</div>}
          <button className="btn">Save</button>
        </form>
        <form className="panel stack" onSubmit={changePassword}>
          <h3>Password</h3>
          <label className="field">
            <span>Current password</span>
            <input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
          </label>
          <label className="field">
            <span>New password</span>
            <input className="input" type="password" autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
          </label>
          {pwMsg && <div className={pwMsg.ok ? "ok-box" : "error-box"}>{pwMsg.text}</div>}
          <button className="btn">Change password</button>
        </form>
      </div>
    </div>
  );
}
