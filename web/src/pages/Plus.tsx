import { useState } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { api, type User } from "../api";
import { longDate, money, useCityCurrency, useMe, useMeta, useSetMe } from "../lib";

export function PlusPage() {
  const { user } = useMe();
  const meta = useMeta();
  const setMe = useSetMe();
  const [confirmCancel, setConfirmCancel] = useState(false);

  const join = useMutation({ mutationFn: () => api<{ user: User }>("/plus", { method: "POST" }), onSuccess: (d) => setMe(d.user) });
  const leave = useMutation({
    mutationFn: () => api<{ user: User }>("/plus", { method: "DELETE" }),
    onSuccess: (d) => {
      setMe(d.user);
      setConfirmCancel(false);
    },
  });

  const currency = useCityCurrency();
  const rates = meta?.currencies[currency];
  const rupees = (n: number) => money(n, currency);
  const price = rates?.plusMonthly ?? 0;
  const pct = Math.round((meta?.plusDiscount ?? 0.1) * 100);
  const fee = rates?.feePerSeat ?? 0;

  return (
    <div className="wrap">
      <div className="plus-hero">
        <div>
          <p className="eyebrow">Ticketflix Plus</p>
          <h1 style={{ marginTop: 8 }}>For people who go every week.</h1>
          <p className="muted" style={{ marginTop: 14, fontSize: 17, maxWidth: "48ch" }}>
            If you see two films a month, Plus usually pays for itself. No lock-in. Cancel from this page whenever you like.
          </p>
          <ul className="perks" style={{ marginTop: 32 }}>
            <li>
              <span>01</span>
              <div>
                <b>{pct}% off every ticket</b>
                <span className="muted small">Applied automatically at checkout, on every seat tier.</span>
              </div>
            </li>
            <li>
              <span>02</span>
              <div>
                <b>No convenience fee</b>
                <span className="muted small">Everyone else pays {rupees(fee)} a seat.</span>
              </div>
            </li>
            <li>
              <span>03</span>
              <div>
                <b>Book a week early</b>
                <span className="muted small">
                  Book {meta?.bookingWindow.plus ?? 14} days ahead instead of {meta?.bookingWindow.regular ?? 7}. Handy for opening weekends.
                </span>
              </div>
            </li>
          </ul>
        </div>

        <div className="sheet" style={{ maxWidth: "none" }}>
          <p className="price-tag">
            {rupees(price)}
            <span className="small muted" style={{ fontFamily: "var(--sans)" }}> / month</span>
          </p>
          <div style={{ marginTop: 20 }}>
            {!user ? (
              <>
                <Link className="btn red wide" to="/signup?next=/plus">Create an account to join</Link>
                <p className="small muted" style={{ marginTop: 10 }}>
                  Already have one? <Link to="/login?next=/plus">Sign in</Link>
                </p>
              </>
            ) : user.role !== "customer" ? (
              <p className="muted">Plus is for customer accounts.</p>
            ) : user.plus ? (
              <div className="stack">
                <div className="ok-box">
                  You're on Plus until <b>{user.plusUntil && longDate(user.plusUntil)}</b>.
                </div>
                <button className="btn ghost wide" disabled={join.isPending} onClick={() => join.mutate()}>
                  Add another month
                </button>
                {confirmCancel ? (
                  <div className="row">
                    <span className="small">Lose the discount right away?</span>
                    <button className="btn danger small" onClick={() => leave.mutate()} disabled={leave.isPending}>Cancel Plus</button>
                    <button className="btn link" onClick={() => setConfirmCancel(false)}>Never mind</button>
                  </div>
                ) : (
                  <button className="btn link" onClick={() => setConfirmCancel(true)}>Cancel membership</button>
                )}
              </div>
            ) : (
              <>
                <button className="btn red wide" disabled={join.isPending} onClick={() => join.mutate()}>
                  {join.isPending ? "Joining…" : `Join for ${rupees(price)}`}
                </button>
                <p className="faint small" style={{ marginTop: 10 }}>Demo checkout. No money is taken.</p>
              </>
            )}
            {(join.error || leave.error) && <div className="error-box" style={{ marginTop: 12 }}>{(join.error ?? leave.error)!.message}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
