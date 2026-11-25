import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, del, post, type Notice } from "../../api";

const AUDIENCES: Record<Notice["audience"], string> = {
  everyone: "Everyone",
  customers: "Customers",
  plus: "Plus members",
  owners: "Theatre owners",
};

export function NoticesAdmin() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["notices", "admin"], queryFn: () => api<{ notices: Notice[] }>("/notices") });
  const [form, setForm] = useState({ title: "", body: "", audience: "everyone" as Notice["audience"] });
  const [error, setError] = useState("");

  const create = useMutation({
    mutationFn: () => post("/admin/notices", form),
    onSuccess: () => {
      setForm({ title: "", body: "", audience: form.audience });
      setError("");
      qc.invalidateQueries({ queryKey: ["notices"] });
    },
    onError: (e) => setError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => del(`/admin/notices/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notices"] }),
  });

  return (
    <div className="grid-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start", gap: 40 }}>
      <section>
        <p className="muted small" style={{ marginBottom: 12 }}>The newest notice for each person shows as a strip under the top bar.</p>
        {!data?.notices.length && <p className="empty">No notices.</p>}
        {data?.notices.map((n) => (
          <article key={n.id} style={{ borderTop: "1px solid var(--rule)", padding: "14px 0" }}>
            <div className="row">
              <span className="tag">{AUDIENCES[n.audience]}</span>
              <span className="mono small faint">{n.createdAt.slice(0, 10)}</span>
              <span className="spacer" />
              <button className="btn link" onClick={() => remove.mutate(n.id)}>Delete</button>
            </div>
            <b style={{ display: "block", marginTop: 8 }}>{n.title}</b>
            <p className="small muted">{n.body}</p>
          </article>
        ))}
      </section>
      <form
        className="panel stack"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <h3>Post a notice</h3>
        <label className="field">
          <span>Who sees it</span>
          <select className="input" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as Notice["audience"] })}>
            {Object.entries(AUDIENCES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Headline</span>
          <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={80} />
        </label>
        <label className="field">
          <span>Message</span>
          <textarea className="input" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required maxLength={600} />
        </label>
        {error && <div className="error-box">{error}</div>}
        <button className="btn red" disabled={create.isPending}>Post</button>
      </form>
    </div>
  );
}
