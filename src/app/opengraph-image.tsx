import { ImageResponse } from "next/og";

export const alt = "Lifeline: see your liquidation coming. Liquidation radar and Telegram alerts for Phoenix perps on Solana.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Illustrative liquidation ladder: longs (blue) below the mark, shorts (orange) above.
const BARS: { h: number; side: "long" | "short" }[] = [
  { h: 40, side: "long" },
  { h: 90, side: "long" },
  { h: 60, side: "long" },
  { h: 170, side: "long" },
  { h: 110, side: "long" },
  { h: 230, side: "long" },
  { h: 150, side: "long" },
  { h: 0, side: "long" },
  { h: 70, side: "short" },
  { h: 120, side: "short" },
  { h: 50, side: "short" },
  { h: 95, side: "short" },
  { h: 30, side: "short" },
];

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#0b0d10",
          color: "#eceef1",
          padding: 72,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", width: 620 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <svg width="64" height="64" viewBox="0 0 24 24">
              <rect width="24" height="24" rx="6" fill="#1a1e25" />
              <path
                d="M3 13h4l2-5 3 9 2.5-6 1.5 2H21"
                fill="none"
                stroke="#7cf3c4"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div style={{ fontSize: 44, fontWeight: 700 }}>Lifeline</div>
          </div>
          <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.08, marginTop: 56 }}>
            See your liquidation coming.
          </div>
          <div style={{ fontSize: 30, color: "#9aa3ae", marginTop: 28, lineHeight: 1.35 }}>
            Live liquidation radar and Telegram alerts for Phoenix perps on Solana.
          </div>
          <div style={{ display: "flex", fontSize: 24, color: "#7cf3c4", marginTop: "auto" }}>
            Read-only · no keys · no signatures
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginLeft: "auto", justifyContent: "flex-end" }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 320 }}>
            {BARS.map((b, i) =>
              b.h === 0 ? (
                <div key={i} style={{ width: 2, height: 300, background: "#6b7380", marginLeft: 6, marginRight: 6 }} />
              ) : (
                <div
                  key={i}
                  style={{
                    width: 22,
                    height: b.h,
                    borderRadius: "4px 4px 0 0",
                    background: b.side === "long" ? "#338ced" : "#e76624",
                  }}
                />
              ),
            )}
          </div>
          <div style={{ display: "flex", gap: 28, fontSize: 20, color: "#9aa3ae", marginTop: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 14, height: 14, background: "#338ced", borderRadius: 3 }} />
              Longs liquidate
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 14, height: 14, background: "#e76624", borderRadius: 3 }} />
              Shorts liquidate
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
