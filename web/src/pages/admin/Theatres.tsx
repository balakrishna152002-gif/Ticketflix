import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, del, post } from "../../api";
import { Toast } from "../../components/Layout";

interface AdminTheatre {
  id: number;
  name: string;
  city: string;
  area: string;
  screens: number;
  currency: string;
  shows: number;
  owner: { name: string; email: string };
}

const blank = { name: "", city: "", area: "", screens: "2", currency: "", ownerName: "", ownerEmail: "", ownerPassword: "" };

export function TheatresAdmin() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin", "theatres"], queryFn: () => api<{ theatres: AdminTheatre[] }>("/admin/theatres") });
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin"] });
    qc.invalidateQueries({ queryKey: ["cities"] });
  };

  const create = useMutation({
    mutationFn: () => post("/admin/theatres", form),
    onSuccess: () => {
      setForm(blank);
      setError("");
      setToast("Theatre added. The owner can sign in now.");
      refresh();
    },
    onError: (e) => setError(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: number) => del(`/admin/theatres/${id}`),
    onSuccess: () => {
      setToast("Theatre removed.");
      refresh();
    },
    onError: (e) => setToast(e.message),
  });

  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="grid-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start", gap: 40 }}>
      <section>
        {!data ? (
          <p className="loading">Loading…</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Theatre</th>
                  <th>Owner</th>
                  <th className="num">Screens</th>
                  <th>Currency</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.theatres.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <b>{t.name}</b>
                      <div className="small muted">{t.area}{t.area && ", "}{t.city}</div>
                    </td>
                    <td>
                      {t.owner.name}
                      <div className="mono small muted">{t.owner.email}</div>
                    </td>
                    <td className="num">{t.screens}</td>
                    <td className="mono small">{t.currency}</td>
                    <td>
                      <button className="btn link" onClick={() => confirm(`Remove ${t.name} and its ${t.shows} showtimes?`) && remove.mutate(t.id)}>
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <form
        className="panel stack"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <h3>Add a theatre</h3>
        <label className="field">
          <span>Name</span>
          <input className="input" value={form.name} onChange={set("name")} required />
        </label>
        <div className="grid-2">
          <label className="field">
            <span>Town</span>
            <input className="input" value={form.city} onChange={set("city")} required list="known-cities" />
          </label>
          <label className="field">
            <span>Area</span>
            <input className="input" value={form.area} onChange={set("area")} />
          </label>
        </div>
        <datalist id="known-cities">
          {[...new Set(data?.theatres.map((t) => t.city))].map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <div className="grid-2">
          <label className="field">
            <span>Screens</span>
            <input className="input" type="number" min={1} max={12} value={form.screens} onChange={set("screens")} required />
          </label>
          <label className="field">
            <span>Ticket prices in</span>
            <select className="input" value={form.currency} onChange={set("currency")}>
              <option value="">Same as the town</option>
              <option value="INR">Rupees (₹)</option>
              <option value="EUR">Euro (€)</option>
            </select>
          </label>
        </div>
        <hr className="rule" />
        <label className="field">
          <span>Owner email</span>
          <input className="input" type="email" value={form.ownerEmail} onChange={set("ownerEmail")} required />
          <small>If they already have a customer account, it becomes an owner account.</small>
        </label>
        <div className="grid-2">
          <label className="field">
            <span>Owner name</span>
            <input className="input" value={form.ownerName} onChange={set("ownerName")} />
          </label>
          <label className="field">
            <span>Temporary password</span>
            <input className="input" type="text" autoComplete="off" value={form.ownerPassword} onChange={set("ownerPassword")} />
          </label>
        </div>
        {error && <div className="error-box">{error}</div>}
        <button className="btn red" disabled={create.isPending}>Add theatre</button>
      </form>
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
