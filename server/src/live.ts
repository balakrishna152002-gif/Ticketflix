import type { Response } from "express";

// Server-sent events: anyone looking at a seat map gets told when seats are taken or released.
const channels = new Map<string, Set<Response>>();

const key = (showId: number, date: string) => `${showId}:${date}`;

export function subscribe(showId: number, date: string, res: Response) {
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  res.flushHeaders();
  res.write("retry: 3000\n\n");

  const k = key(showId, date);
  const set = channels.get(k) ?? new Set();
  set.add(res);
  channels.set(k, set);

  const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
  res.on("close", () => {
    clearInterval(ping);
    set.delete(res);
    if (set.size === 0) channels.delete(k);
  });
}

export function publish(showId: number, date: string, payload: { taken: string[]; held: string[] }) {
  const set = channels.get(key(showId, date));
  if (!set) return;
  const msg = `event: seats\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) res.write(msg);
}
