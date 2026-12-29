import { encode } from "uqr";

/** QR code dessiné sur place : aucune adresse n'est envoyée à un service extérieur. */
export function Qr({ value, label = "", className }: { value: string; label?: string; className?: string }) {
  const { data, size } = encode(value, { ecc: "M", border: 1 });
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className={className} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <path d={path} fill="#0f172a" />
    </svg>
  );
}
