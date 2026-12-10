import { ImageResponse } from "next/og";

/** TAIM STORE shopping-bag app icon in the Royal Neon Navy identity. */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  const n = size === "512" ? 512 : 192;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden", background: "radial-gradient(circle at 25% 15%,#173b78 0%,#071329 55%,#09091f 100%)" }}>
        <div style={{ position: "absolute", width: "75%", height: "30%", border: "12px solid #22d3ee", borderRightColor: "#a855f7", borderBottomColor: "#2563eb", borderRadius: "50%", transform: "rotate(-24deg)", top: "48%", left: "10%" }} />
        <div style={{ position: "absolute", width: "54%", height: "58%", top: "24%", left: "23%", border: "9px solid #60a5fa", borderRadius: "17% 17% 23% 23%", background: "linear-gradient(145deg,#102b58,#07152d 70%)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 34px #2563eb88" }}>
          <div style={{ position: "absolute", width: "42%", height: "20%", top: "-22%", border: "9px solid #67e8f9", borderBottom: "0", borderRadius: "80% 80% 0 0" }} />
          <div style={{ fontSize: n * 0.43, fontWeight: 900, color: "#eff6ff", lineHeight: 1, textShadow: "0 0 20px #60a5fa" }}>T</div>
        </div>
      </div>
    ),
    { width: n, height: n },
  );
}
