export function Poster({ src, title, note, className = "" }: { src: string | null; title: string; note?: string; className?: string }) {
  if (src) return <img className={`poster ${className}`} src={src} alt={`${title} poster`} loading="lazy" />;
  return (
    <div className={`poster blank ${className}`} role="img" aria-label={title}>
      <b>{title}</b>
      <small>{note ?? "Poster soon"}</small>
    </div>
  );
}
