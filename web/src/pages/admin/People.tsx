import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type Amount } from "../../api";
import { longDate, moneyList } from "../../lib";

interface Member {
  id: number;
  name: string;
  email: string;
  phone: string;
  plus: boolean;
  plusUntil: string | null;
  joined: string;
  bookings: number;
  spent: Amount[];
}

export function PeopleAdmin() {
  const { data } = useQuery({ queryKey: ["admin", "members"], queryFn: () => api<{ members: Member[] }>("/admin/members") });
  const [plusOnly, setPlusOnly] = useState(false);
  const [q, setQ] = useState("");
  if (!data) return <p className="loading">Loading…</p>;

  const needle = q.trim().toLowerCase();
  const rows = data.members.filter((m) => (!plusOnly || m.plus) && (!needle || `${m.name} ${m.email} ${m.phone}`.toLowerCase().includes(needle)));

  return (
    <>
      <div className="row" style={{ marginBottom: 16 }}>
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search name, email, phone" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="row small" style={{ gap: 6 }}>
          <input type="checkbox" checked={plusOnly} onChange={(e) => setPlusOnly(e.target.checked)} /> Plus members only
        </label>
        <span className="spacer" />
        <span className="small muted mono">{rows.length} shown</span>
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Name</th>
              <th>Contact</th>
              <th>Plus</th>
              <th>Joined</th>
              <th className="num">Bookings</th>
              <th className="num">Spent</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>
                  <span className="mono small">{m.email}</span>
                  {m.phone && <div className="mono small muted">{m.phone}</div>}
                </td>
                <td>{m.plus ? <span className="small">until {m.plusUntil && longDate(m.plusUntil)}</span> : <span className="faint">—</span>}</td>
                <td className="mono small">{m.joined.slice(0, 10)}</td>
                <td className="num">{m.bookings}</td>
                <td className="num">{moneyList(m.spent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
