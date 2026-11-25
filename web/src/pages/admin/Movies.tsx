import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, del, type Movie } from "../../api";
import { Poster } from "../../components/Poster";
import { Toast } from "../../components/Layout";
import { runtime } from "../../lib";

type AdminMovie = Movie & { shows: number };

export function MoviesAdmin() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin", "movies"], queryFn: () => api<{ movies: AdminMovie[] }>("/admin/movies") });
  const [editing, setEditing] = useState<AdminMovie | "new" | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const remove = useMutation({
    mutationFn: (m: AdminMovie) => del(`/admin/movies/${m.id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["movies"] });
      setToast("Movie removed.");
    },
    onError: (e) => setToast(e.message),
  });

  if (!data) return <p className="loading">Loading…</p>;
  const groups = [
    { title: "Now showing", items: data.movies.filter((m) => m.status === "now") },
    { title: "Coming soon", items: data.movies.filter((m) => m.status === "soon") },
  ];

  return (
    <>
      <div className="row" style={{ marginBottom: 20 }}>
        <p className="muted small">{data.movies.length} titles</p>
        <span className="spacer" />
        <button className="btn red" onClick={() => setEditing("new")}>Add a movie</button>
      </div>
      {groups.map((g) => (
        <section key={g.title} style={{ marginBottom: 36 }}>
          <p className="eyebrow" style={{ paddingBottom: 8, borderBottom: "1px solid var(--ink)" }}>{g.title}</p>
          {!g.items.length && <p className="empty">None.</p>}
          {g.items.map((m) => (
            <div className="movie-admin" key={m.id}>
              <Poster src={m.poster} title={m.title} />
              <div>
                <b>{m.title}</b>
                <p className="mono small muted">
                  {[m.certificate, m.language, runtime(m.runtime), m.status === "now" ? `${m.shows} shows/day` : m.releaseDate].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn ghost small" onClick={() => setEditing(m)}>Edit</button>
                <button
                  className="btn link"
                  onClick={() => confirm(`Delete ${m.title}? Its showtimes go too.`) && remove.mutate(m)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </section>
      ))}
      {editing && (
        <MovieForm
          movie={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            setToast(msg);
            qc.invalidateQueries({ queryKey: ["admin"] });
            qc.invalidateQueries({ queryKey: ["movies"] });
            qc.invalidateQueries({ queryKey: ["movie"] });
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function MovieForm({ movie, onClose, onSaved }: { movie: AdminMovie | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(movie?.status ?? "now");
  const [preview, setPreview] = useState<string | null>(movie?.poster ?? null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = new FormData(e.currentTarget);
    if (!(body.get("poster") as File | null)?.size) body.delete("poster");
    try {
      await api(movie ? `/admin/movies/${movie.id}` : "/admin/movies", { method: movie ? "PUT" : "POST", body });
      onSaved(movie ? "Movie updated." : "Movie added.");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <dialog className="modal" ref={ref} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <h2>{movie ? "Edit movie" : "Add a movie"}</h2>
        <label className="field">
          <span>Title</span>
          <input className="input" name="title" defaultValue={movie?.title} required />
        </label>
        <div className="grid-2">
          <label className="field">
            <span>Status</span>
            <select className="input" name="status" value={status} onChange={(e) => setStatus(e.target.value as "now" | "soon")}>
              <option value="now">Now showing</option>
              <option value="soon">Coming soon</option>
            </select>
          </label>
          {status === "soon" ? (
            <label className="field">
              <span>Release date</span>
              <input className="input" type="date" name="releaseDate" defaultValue={movie?.releaseDate ?? ""} />
            </label>
          ) : (
            <label className="field">
              <span>Certificate</span>
              <select className="input" name="certificate" defaultValue={movie?.certificate ?? "U/A"}>
                {["U", "U/A", "A", "S"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="grid-2">
          <label className="field">
            <span>Language</span>
            <input className="input" name="language" defaultValue={movie?.language} />
          </label>
          <label className="field">
            <span>Runtime (minutes)</span>
            <input className="input" type="number" min={0} max={400} name="runtime" defaultValue={movie?.runtime || ""} />
          </label>
        </div>
        <label className="field">
          <span>Genre</span>
          <input className="input" name="genre" placeholder="Drama · Thriller" defaultValue={movie?.genre} />
        </label>
        <label className="field">
          <span>Synopsis</span>
          <textarea className="input" name="synopsis" maxLength={1000} defaultValue={movie?.synopsis} />
        </label>
        <div className="row" style={{ alignItems: "flex-start" }}>
          {preview && <img src={preview} alt="" style={{ width: 64, aspectRatio: "2/3", objectFit: "cover", borderRadius: 2 }} />}
          <label className="field" style={{ flex: 1 }}>
            <span>Poster</span>
            <input
              className="input"
              type="file"
              name="poster"
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setPreview(URL.createObjectURL(f));
              }}
            />
            <small>JPG, PNG or WebP, up to 3 MB. Portrait works best.</small>
          </label>
        </div>
        {error && <div className="error-box">{error}</div>}
        <div className="row">
          <button type="button" className="btn ghost" onClick={() => ref.current?.close()}>Cancel</button>
          <span className="spacer" />
          <button className="btn red" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </dialog>
  );
}
