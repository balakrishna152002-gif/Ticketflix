import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, post, type Booking } from "../api";
import { clock, localTime } from "../lib";

// BarcodeDetector ships in Chrome on Android and macOS but isn't in TypeScript's DOM types yet.
interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (opts: { formats: string[] }) => Detector;
  }
}

interface Result {
  at: number;
  ok: boolean;
  message: string;
  booking?: Booking;
}

const canScan = () => typeof window !== "undefined" && !!window.BarcodeDetector && !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

export function CheckIn() {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const video = useRef<HTMLVideoElement>(null);
  const lastScan = useRef({ value: "", at: 0 });

  async function submit(value: string) {
    if (!value.trim() || busy) return;
    setBusy(true);
    try {
      const { booking } = await post<{ booking: Booking }>("/owner/checkin", { code: value });
      setResults((r) => [{ at: Date.now(), ok: true, message: `Admit ${booking.seats.length}`, booking }, ...r].slice(0, 8));
      setCode("");
      qc.invalidateQueries({ queryKey: ["owner-bookings"] });
    } catch (err) {
      const booking = err instanceof ApiError ? (err.body.booking as Booking | undefined) : undefined;
      setResults((r) => [{ at: Date.now(), ok: false, message: (err as Error).message, booking }, ...r].slice(0, 8));
    } finally {
      // Clear either way: the next ticket in the queue is a different code.
      setCode("");
      setBusy(false);
    }
  }

  // Camera scanning loop. The same code is ignored for a few seconds so one ticket isn't submitted repeatedly.
  useEffect(() => {
    if (!scanning || !window.BarcodeDetector) return;
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const [hit] = await detector.detect(video.current);
            const now = Date.now();
            if (hit && (hit.rawValue !== lastScan.current.value || now - lastScan.current.at > 4000)) {
              lastScan.current = { value: hit.rawValue, at: now };
              await submit(hit.rawValue);
            }
          } catch {
            // a frame that can't be read; try the next one
          }
          timer = window.setTimeout(tick, 350);
        };
        tick();
      } catch {
        setScanning(false);
        setResults((r) => [{ at: Date.now(), ok: false, message: "Couldn't open the camera. Type the code instead." }, ...r]);
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- submit only reads state through setters
  }, [scanning]);

  return (
    <div className="checkin">
      <div className="stack">
        <form
          className="row"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            submit(code);
          }}
        >
          <input
            className="input mono"
            style={{ flex: 1, minWidth: 180, textTransform: "uppercase" }}
            placeholder="TF-XXXXXX"
            aria-label="Booking code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
          />
          <button className="btn red" disabled={busy || !code.trim()}>Check in</button>
        </form>
        {canScan() ? (
          <div>
            <button className="btn ghost" type="button" onClick={() => setScanning((s) => !s)}>
              {scanning ? "Stop camera" : "Scan with camera"}
            </button>
            {scanning && <video ref={video} className="scanner" muted playsInline />}
          </div>
        ) : (
          <p className="small faint">Camera scanning works in Chrome on a phone over HTTPS. Typing the code works everywhere.</p>
        )}
      </div>

      <div>
        {!results.length && <p className="muted small">Scan a ticket or type its code. Only tickets for today's shows at your theatre can be checked in.</p>}
        {results.map((r) => (
          <div key={r.at} className={`checkin-result ${r.ok ? "ok" : "bad"}`}>
            <b>{r.message}</b>
            {r.booking && (
              <p className="mono small">
                {r.booking.ref} · {r.booking.movie.title} · {clock(r.booking.slot)} · Screen {r.booking.screen} · {r.booking.seats.join(" ")}
                {r.booking.customer && ` · ${r.booking.customer.name}`}
                {!r.ok && r.booking.checkedInAt && ` · in at ${localTime(r.booking.checkedInAt)}`}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
