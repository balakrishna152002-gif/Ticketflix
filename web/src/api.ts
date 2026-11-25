export type Role = "customer" | "owner" | "admin";

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: Role;
  plus: boolean;
  plusUntil: string | null;
}

export interface Movie {
  id: number;
  title: string;
  language: string;
  runtime: number;
  certificate: string;
  genre: string;
  synopsis: string;
  poster: string | null;
  status: "now" | "soon";
  releaseDate: string | null;
}

export interface Slot {
  id: string;
  label: string;
}

export interface Meta {
  slots: Slot[];
  feePerSeat: number;
  plusDiscount: number;
  plusMonthly: number;
  bookingWindow: { regular: number; plus: number };
  today: string;
}

export interface ShowSummary {
  id: number;
  screen: number;
  slot: string;
  label: string;
  seatsLeft: number;
  capacity: number;
  started: boolean;
}

export interface TheatreShows {
  id: number;
  name: string;
  area: string;
  city: string;
  shows: ShowSummary[];
}

export interface Tier {
  id: string;
  label: string;
  price: number;
  rows: string[];
}

export interface ShowDetail {
  show: { id: number; screen: number; slot: string; label: string; date: string; started: boolean };
  movie: Movie;
  theatre: { id: number; name: string; area: string; city: string };
  layout: { rows: string[]; seatsPerRow: number; aislesAfter: number[]; tiers: Tier[]; maxSeats: number };
  taken: string[];
  pricing: { feePerSeat: number; plusDiscount: number; plus: boolean };
}

export interface Booking {
  ref: string;
  movie: { id: number | null; title: string; poster: string | null };
  theatre: { id: number | null; name: string; city: string; area: string };
  screen: number;
  date: string;
  slot: string;
  slotLabel: string;
  seats: string[];
  subtotal: number;
  discount: number;
  fee: number;
  total: number;
  status: "confirmed" | "cancelled";
  createdAt: string;
  past: boolean;
  cancellable: boolean;
  customer?: { name: string; email: string };
}

export interface Notice {
  id: number;
  title: string;
  body: string;
  audience: "everyone" | "customers" | "plus" | "owners";
  createdAt: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(`/api${path}`, {
    credentials: "same-origin",
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  return data as T;
}

export const post = <T>(path: string, json?: unknown) => api<T>(path, { method: "POST", json: json ?? {} });
export const put = <T>(path: string, json?: unknown) => api<T>(path, { method: "PUT", json: json ?? {} });
export const del = <T>(path: string) => api<T>(path, { method: "DELETE" });
