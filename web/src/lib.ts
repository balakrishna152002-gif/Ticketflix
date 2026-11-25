import { useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Meta, type User } from "./api";

export function useMe() {
  const q = useQuery({ queryKey: ["me"], queryFn: () => api<{ user: User | null }>("/auth/me"), staleTime: 60_000 });
  return { user: q.data?.user ?? null, loading: q.isPending };
}

export function useSetMe() {
  const qc = useQueryClient();
  return (user: User | null) => {
    qc.setQueryData(["me"], { user });
    qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" });
  };
}

export function useMeta() {
  return useQuery({ queryKey: ["meta"], queryFn: () => api<Meta>("/meta"), staleTime: 5 * 60_000 }).data;
}

// ---- chosen city, kept in localStorage ----

const CITY_KEY = "tf.city";
const listeners = new Set<() => void>();

function readCity(): string {
  try {
    return localStorage.getItem(CITY_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setCity(city: string) {
  try {
    localStorage.setItem(CITY_KEY, city);
  } catch {
    // private mode: fine, city just won't stick
  }
  listeners.forEach((l) => l());
}

export function useCity(): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readCity,
    () => "",
  );
}

// ---- formatting ----

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function runtime(mins: number) {
  if (!mins) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

/** "18:00" → "6:00 PM" */
export function clock(slot: string) {
  const [h = 0, m = 0] = slot.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function parseDay(iso: string) {
  return new Date(`${iso}T00:00:00`);
}

export function addDays(iso: string, n: number) {
  const d = parseDay(iso);
  d.setDate(d.getDate() + n);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function longDate(iso: string) {
  return parseDay(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

export function friendlyDay(iso: string, today: string) {
  if (iso === today) return "Today";
  if (iso === addDays(today, 1)) return "Tomorrow";
  return parseDay(iso).toLocaleDateString("en-IN", { weekday: "short" });
}
