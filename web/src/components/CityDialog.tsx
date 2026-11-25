import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { setCity, useCity } from "../lib";

export function useCities() {
  return useQuery({ queryKey: ["cities"], queryFn: () => api<{ cities: { city: string; theatres: number }[] }>("/cities") });
}

export function CityGrid({ onPick }: { onPick?: () => void }) {
  const { data } = useCities();
  const current = useCity();
  return (
    <div className="city-list">
      {data?.cities.map((c) => (
        <button
          key={c.city}
          className={c.city === current ? "on" : ""}
          onClick={() => {
            setCity(c.city);
            onPick?.();
          }}
        >
          <b>{c.city}</b>
          <small>
            {c.theatres} {c.theatres === 1 ? "theatre" : "theatres"}
          </small>
        </button>
      ))}
    </div>
  );
}

export function CityDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog className="modal" ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <form method="dialog">
        <div className="row">
          <h2>Where are you watching?</h2>
          <span className="spacer" />
          <button className="btn link" aria-label="Close">Close</button>
        </div>
        <CityGrid onPick={() => ref.current?.close()} />
      </form>
    </dialog>
  );
}
