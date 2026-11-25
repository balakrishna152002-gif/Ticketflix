import { Link } from "react-router";

export function NotFound() {
  return (
    <div className="wrap">
      <p className="eyebrow">404</p>
      <h1 style={{ marginTop: 8 }}>Wrong screen.</h1>
      <p className="muted" style={{ marginTop: 12 }}>This page isn't showing anywhere.</p>
      <Link to="/" className="btn" style={{ marginTop: 20 }}>Back to the listings</Link>
    </div>
  );
}
