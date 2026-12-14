import { encode } from "uqr";

export function QrCode({ value, size = 168 }: { value: string; size?: number }) {
  const qr = encode(value, { ecc: "M", border: 2 });
  const cell = size / qr.size;
  const rects: string[] = [];
  qr.data.forEach((row, y) => {
    row.forEach((on, x) => {
      if (on) {
        rects.push(
          `M${(x * cell).toFixed(2)} ${(y * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}Z`,
        );
      }
    });
  });
  return (
    <svg
      className="pp-qr"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`QR code for ${value}`}
    >
      <path d={rects.join("")} fill="#141210" />
    </svg>
  );
}
